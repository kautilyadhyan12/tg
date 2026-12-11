# Makes the iPhone store check's fixtures (ROADMAP Stage 5 41i) with Python's own plist writer, which writes Apple's
# binary and XML forms as Xcode does: an Info.plist in both forms, and a small .ipa holding what the check reads.
# Run from this folder: python make.py
import datetime
import plistlib
import zipfile

info = {
    "CFBundleIdentifier": "com.kwazo.app",
    "CFBundleShortVersionString": "1.0.0",
    "CFBundleVersion": "7",
    "CFBundleDisplayName": "KWAZO",
    "ITSAppUsesNonExemptEncryption": False,
    "LSRequiresIPhoneOS": True,
    "UIDeviceFamily": [1],
    "NSAppTransportSecurity": {"NSAllowsArbitraryLoads": False, "NSAllowsLocalNetworking": True},
    "CFBundleURLTypes": [{"CFBundleURLSchemes": ["kwazo", "com.kwazo.app"]}],
    "LSApplicationQueriesSchemes": ["instagram-stories"],
    "NSCameraUsageDescription": "KWAZO uses the camera — café \U0001F3CB test.",
    "MinimumOSVersion": "16.4",
    "Big": 2**60,
    "Negative": -5,
    "Ratio": 0.25,
    "Built": datetime.datetime(2026, 12, 10, 6, 30, 0),
    "Blob": b"\x00\x01KWAZO",
    "Empty": {},
}

with open("Info.bplist", "wb") as f:
    plistlib.dump(info, f, fmt=plistlib.FMT_BINARY, sort_keys=True)
with open("Info.xml", "wb") as f:
    plistlib.dump(info, f, fmt=plistlib.FMT_XML, sort_keys=True)

# A signing profile is the XML plist inside Apple's signature: made-up bytes either side stand in for it.
profile = {
    "Name": "*[expo] com.kwazo.app AppStore",
    "TeamIdentifier": ["ABCDE12345"],
    "Entitlements": {
        "application-identifier": "ABCDE12345.com.kwazo.app",
        "get-task-allow": False,
        "aps-environment": "production",
    },
}
wrapped = b"\x30\x82\x1f\x00made-up signature " + plistlib.dumps(profile, fmt=plistlib.FMT_XML) + b" made-up signature end\x00\x01"

config = b'{"name":"KWAZO","slug":"ai-home-gym","ios":{"bundleIdentifier":"com.kwazo.app"},"extra":{"apiUrl":"https://api.getkwazo.com","webUrl":"https://getkwazo.com"}}'

with zipfile.ZipFile("kwazo-fixture.ipa", "w", zipfile.ZIP_DEFLATED) as z:
    app = "Payload/KWAZO.app/"
    with open("Info.bplist", "rb") as f:
        z.writestr(app + "Info.plist", f.read())
    z.writestr(app + "EXConstants.bundle/app.config", config)
    z.writestr(app + "embedded.mobileprovision", wrapped)
    z.writestr(app + "main.jsbundle", b"\xc6\x1f\xbc\x03 made-up bytecode")
