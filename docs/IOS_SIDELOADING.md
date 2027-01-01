# Sideloading the iOS IPA

> **Draft – not yet verified.** Neither route below has been tested end to end
> with a ReactTube IPA yet. The steps follow the tools' own documentation as of
> December 2026. Please report results (working or not) in an issue.

This guide installs the unsigned **iPhone/iPad IPA without Siri**
(`reacttube-ios-no-siri.ipa`) with a free or paid Apple Account, without Xcode.
If you have a Mac with Xcode, building from source is still the supported route;
see the [iOS build and signing guide](IOS_LOCAL_BUILD.md).

## Before you start

### Getting the IPA

Download `reacttube-ios-no-siri.ipa` from the assets of the latest
[GitHub release](https://github.com/Duell10111/ReactTube/releases/latest).
Releases published before this file was added do not contain it.

For an unreleased build, start the
[Build workflow](../.github/workflows/build.yml) manually with `build-ios-phone`
enabled. Its Actions artifact `reacttube-ios-no-siri` requires a GitHub login,
expires after 90 days and must be unzipped to get the `.ipa` file.

Do not use `reacttube-ios-siri.ipa`: the Siri variant needs App Groups and Siri
provisioning from a paid team and cannot be signed with a free account.

### Free Apple Account limits

Apple applies these limits to free (Personal Team) signing, independent of the
tool you use:

- The installed app stops launching after **7 days** and must be re-signed
  (refreshed). Your data stays as long as the bundle ID is unchanged.
- At most **3 sideloaded apps** can be installed at the same time.
- At most **10 App IDs per 7 days**. ReactTube registers one App ID for the app
  and one each for the embedded Apple Watch app (`<bundle ID>.watch`), the share
  extension (`<bundle ID>.share`) and the Safari extension
  (`<bundle ID>.safari`). Changing the bundle ID registers new App IDs.

A paid Apple Developer account extends validity to one year and removes the
3-app limit.

### Device setup (both tools)

1. Connect the iPhone or iPad to the computer by USB, unlock it and tap
   **Trust** when asked.
2. On iOS 16 or later, enable **Settings > Privacy & Security > Developer Mode**
   and restart the device when prompted. The switch may only appear after the
   first sideloaded install.
3. After installing, if the app does not open, trust your Apple Account under
   **Settings > General > VPN & Device Management**.

### Known open questions

- Whether the embedded Apple Watch app survives re-signing with a free account,
  and whether it installs on the paired watch, is untested. Phone and tablet
  playback do not depend on it.
- Background audio uses `UIBackgroundModes` in `Info.plist`, which does not need
  a special entitlement, so it is expected to keep working.

## Option A: Sideloadly

[Sideloadly](https://sideloadly.io) is a free, closed-source installer for macOS
10.12+ and Windows 7 SP1+ (Windows 10 or later recommended).

**Windows prerequisite:** Sideloadly requires the **web (non-Microsoft Store)
versions of iTunes and iCloud**. Uninstall the Microsoft Store versions first,
then install the web versions linked on the Sideloadly homepage. macOS needs no
extra software.

1. Download and install Sideloadly from [sideloadly.io](https://sideloadly.io)
   only.
2. Connect and unlock the device. It should appear in Sideloadly's device list.
3. Drag `reacttube-ios-no-siri.ipa` onto the Sideloadly window.
4. Enter your Apple Account email.
5. Optional, under **Advanced Options**:
   - Enable automatic refresh so the Sideloadly daemon re-signs the app before
     it expires. This requires the computer to be running and the device to be
     reachable over USB or Wi-Fi.
   - Leave the bundle ID unchanged unless you want a second copy; a new bundle ID
     costs new App IDs and starts with empty app data.
6. Click **Start**, enter your Apple Account password and the two-factor code
   when asked.
7. Complete the [device setup](#device-setup-both-tools) steps and open
   ReactTube.

**Updating:** load the new IPA with the same Apple Account and bundle ID. This
replaces the app and keeps its data.

**Refreshing over Wi-Fi:** connect by USB once, then enable "Show this iPhone when
on Wi-Fi" in Finder (macOS) or "Sync with this iPhone over Wi-Fi" in iTunes
(Windows). Windows may also need Bonjour.

**Common errors** (see the [Sideloadly FAQ](https://sideloadly.io/faq) for more):

| Error                                                                  | Fix                                                            |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `LOCKDOWN_E_INVALID_HOST_ID`                                           | Trust the computer on the device again and reboot both.        |
| `NP_E_CONN_FAILED` / `AFC_E_MUX_ERROR` (Windows)                       | Replace the Microsoft Store iTunes with the web version.       |
| `maximum number of installed apps using a free developer profile`      | Remove another sideloaded app (3-app limit).                   |
| `maximum App ID limit has been reached`                                | Wait until older App IDs expire (10 per 7 days).               |
| `The identity used to sign the executable is no longer valid`          | Check date and time on computer and device, then re-sign.      |
| `Failed to obtain anisette`                                            | Switch to **Local Anisette** in the advanced options.          |
| `Sideloadly cannot be opened because the developer cannot be verified` | macOS: System Settings > Privacy & Security > **Open Anyway**. |

## Option B: iloader

[iloader](https://iloader.app) is a free, open-source (MIT) sideloader for
macOS, Windows and Linux. Besides setting up SideStore, it can install any IPA.

> iloader currently receives only important bug fixes while its successor,
> iloader-next, is in development. Its pages do not mention automatic refresh,
> so plan to re-install the IPA every 7 days with a free account.

**Prerequisites:**

- Windows: iTunes must be installed.
- macOS: none.
- Linux: `usbmuxd` (usually preinstalled, otherwise install it with your package
  manager).

1. Download iloader from the
   [GitHub releases](https://github.com/nab138/iloader/releases/latest) or
   [iloader.app](https://iloader.app) only. Homebrew, AUR and COPR packages are
   unofficial.
2. Connect and unlock the device, then open iloader.
3. Sign in with your Apple Account. Two-factor authentication is needed the first
   time only.
4. Choose the action that imports an IPA and select
   `reacttube-ios-no-siri.ipa`.
5. Complete the [device setup](#device-setup-both-tools) steps and open
   ReactTube.

iloader can also list and revoke your development certificates and App IDs,
which helps when the 10-App-ID limit is reached. If something fails, use
**View Logs** (set the log level to **Debug** if empty) and include the log in a
report.

### Alternative: SideStore for on-device refresh

iloader's main purpose is to install [SideStore](https://sidestore.io) together
with its pairing file. SideStore can then install `reacttube-ios-no-siri.ipa`
and refresh it on the device without a computer. Note that SideStore itself also
counts towards the 3-app limit.

Instead of importing the IPA manually, add the ReactTube source in SideStore
(**Sources > +**) so that new releases show up as updates:

```text
https://github.com/Duell10111/ReactTube/releases/latest/download/apps.json
```

Every release attaches its own `apps.json`, which points at that release's
`reacttube-ios-no-siri.ipa`. When SideStore offers to remove app extensions,
removing them saves the App ID of the embedded Apple Watch app.

## Apple TV

Sideloadly also lists Apple TV (tvOS) sideloading with
`reacttube-tvos-no-siri.ipa`, which is attached to every release. Apple TV models
without a USB port can only be reached from macOS: open
**Settings > Remotes and Devices > Remote App and Devices** on the Apple TV and
keep that screen open while pairing. This route has not been tested with
ReactTube either. iloader does not mention tvOS support.
