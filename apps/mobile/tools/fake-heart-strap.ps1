# A heart rate strap played by this laptop (ROADMAP Stage 5 item 37f-i), for the phone's walk when no real
# strap or watch is at hand. Windows' own Bluetooth serves the standard Heart Rate service (0x180D) and sends
# its measurement (0x2A37) once a second in a real Polar H10's shape: flags 0x16 (skin felt, beat times
# follow), the beat rate, one beat time. Nothing to install: Windows PowerShell 5.1 and the laptop's
# Bluetooth, switched on (Settings > Bluetooth & devices), its radio able to serve (checked 2026-11-12 on
# this laptop's Intel Wireless Bluetooth: IsPeripheralRoleSupported True).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/fake-heart-strap.ps1 [-Plan run|steady|late] [-Seconds 600]
#
# run (the default): two minutes rising from 95 to 150, then 150 to 165; at each fifth minute 10 s with no
# skin under the strap (flags 0x04), then 20 s of nothing at all, as a strap taken off or out of reach. The
# phone must show No signal for both, never a number, and connect again by itself. steady: 120 throughout.
# late (37v, the second running hunt's D1): a watch whose heart rate starts late. 120 for the first 30 s, so the
# phone hears it; then for 120 s the heart rate service is taken away while the laptop can still be connected to
# (a battery service stays), as a watch with its heart rate off: the phone finds no heart rate three times and gives
# up; then 120 again. The phone must show the heart rate again within about a minute.
# Ctrl+C stops it; the laptop's Bluetooth is left as it was.
param(
  [ValidateSet("run", "steady", "late")] [string]$Plan = "run",
  [int]$Seconds = 600
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattServiceProvider, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IBuffer, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTaskOf = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($operation, [Type]$resultType) {
  $task = $asTaskOf.MakeGenericMethod($resultType).Invoke($null, @($operation))
  if (-not $task.Wait(10000)) { throw "Bluetooth did not answer in 10 s." }
  $task.Result
}

$gatt = "Windows.Devices.Bluetooth.GenericAttributeProfile"
$heartService = [Guid]"0000180d-0000-1000-8000-00805f9b34fb"
$heartMeasurement = [Guid]"00002a37-0000-1000-8000-00805f9b34fb"
$batteryService = [Guid]"0000180f-0000-1000-8000-00805f9b34fb"
$batteryLevel = [Guid]"00002a19-0000-1000-8000-00805f9b34fb"

$advertising = New-Object "$gatt.GattServiceProviderAdvertisingParameters"
$advertising.IsConnectable = $true
$advertising.IsDiscoverable = $true

# The heart rate service, made and served. Made afresh to put it back: Windows sends nothing on one served again.
function Start-Heart {
  $made = Await ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattServiceProvider]::CreateAsync($heartService)) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattServiceProviderResult])
  if ($made.Error -ne "Success") { throw "The laptop cannot serve a heart rate strap: $($made.Error). Is its Bluetooth on?" }
  $made.ServiceProvider

  $parameters = New-Object "$gatt.GattLocalCharacteristicParameters"
  $parameters.CharacteristicProperties = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattCharacteristicProperties]::Notify
  $parameters.ReadProtectionLevel = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattProtectionLevel]::Plain
  $parameters.UserDescription = "Heart Rate Measurement"
  $madeCharacteristic = Await ($made.ServiceProvider.Service.CreateCharacteristicAsync($heartMeasurement, $parameters)) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattLocalCharacteristicResult])
  if ($madeCharacteristic.Error -ne "Success") { throw "The heart rate measurement was not made: $($madeCharacteristic.Error)." }
  $madeCharacteristic.Characteristic
  $made.ServiceProvider.StartAdvertising($advertising)
}
$provider, $measurement = Start-Heart

# late: a battery service the whole time, so the laptop can be connected to while its heart rate is away.
$battery = $null
if ($Plan -eq "late") {
  $madeBattery = Await ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattServiceProvider]::CreateAsync($batteryService)) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattServiceProviderResult])
  if ($madeBattery.Error -ne "Success") { throw "The laptop cannot serve a battery service: $($madeBattery.Error)." }
  $battery = $madeBattery.ServiceProvider
  $level = New-Object "$gatt.GattLocalCharacteristicParameters"
  $level.CharacteristicProperties = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattCharacteristicProperties]::Read
  $level.ReadProtectionLevel = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattProtectionLevel]::Plain
  $level.StaticValue = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer([byte[]](90))
  $madeLevel = Await ($battery.Service.CreateCharacteristicAsync($batteryLevel, $level)) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattLocalCharacteristicResult])
  if ($madeLevel.Error -ne "Success") { throw "The battery level was not made: $($madeLevel.Error)." }
  $battery.StartAdvertising($advertising)
}
Write-Host "Serving a heart rate strap as this laptop's Bluetooth name ($env:COMPUTERNAME). Plan: $Plan. Ctrl+C stops it."

$notified = [System.Collections.Generic.IReadOnlyList[Windows.Devices.Bluetooth.GenericAttributeProfile.GattClientNotificationResult]]
$heartAway = $false
try {
  for ($s = 0; $s -lt $Seconds; $s++) {
    $inMinute = $s % 300
    if ($Plan -eq "late" -and $s -ge 30 -and $s -lt 150) {
      if (-not $heartAway) {
        $provider.StopAdvertising()
        $heartAway = $true
        Write-Host "Heart rate service taken away: the laptop can still be connected to, with no heart rate."
      }
      $bytes = $null
      $said = "no heart rate service"
    } elseif ($Plan -eq "run" -and $s -ge 240 -and $inMinute -ge 270 -and $inMinute -lt 280) {
      $bytes = [byte[]](0x04, 0) # no skin under the strap
      $said = "no skin"
    } elseif ($Plan -eq "run" -and $s -ge 240 -and $inMinute -ge 280) {
      $bytes = $null # taken off: nothing sent
      $said = "nothing"
    } else {
      if ($heartAway) {
        $provider, $measurement = Start-Heart
        $heartAway = $false
        Write-Host "Heart rate service back."
      }
      $bpm = if ($Plan -eq "steady" -or $Plan -eq "late") { 120 } elseif ($s -lt 120) { [int](95 + 55 * $s / 120) } else { 150 + [int](7.5 + 7.5 * [Math]::Sin($s / 23.0)) }
      $beat = [int](60.0 / $bpm * 1024) # the time between beats, 1/1024 s, as the strap's own
      $bytes = [byte[]](0x16, $bpm, ($beat -band 0xff), ($beat -shr 8))
      $said = "$bpm bpm"
    }
    if ($null -ne $bytes) {
      # The bytes as Windows' own buffer: PowerShell cannot hand a DataWriter's to NotifyValueAsync.
      $buffer = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes)
      $sent = Await ($measurement.NotifyValueAsync($buffer)) $notified
      Write-Host ("{0,4}s  {1,-8}  phones listening: {2}" -f $s, $said, $sent.Count)
    } else {
      Write-Host ("{0,4}s  {1}" -f $s, $said)
    }
    Start-Sleep -Milliseconds 1000
  }
} finally {
  if (-not $heartAway) { $provider.StopAdvertising() }
  if ($null -ne $battery) { $battery.StopAdvertising() }
  Write-Host "Stopped."
}
