# The phone's step queue checked on the laptop (ROADMAP Stage 5 item 37v): the real
# modules/run-motion/android/.../StepQueue.kt and its check, modules/run-motion/check/StepQueueCheck.kt, by check-kotlin.ps1.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File apps/mobile/tools/check-step-queue.ps1
& (Join-Path $PSScriptRoot "check-kotlin.ps1") step-queue
exit $LASTEXITCODE
