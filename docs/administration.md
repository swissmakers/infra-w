# Users and Sign-in

Administrators manage accounts, sign-in sessions, status checks, SSH host keys and notifications. Users manage their own devices, password and API tokens.

## Version

The **Settings** overview shows administrators the INFRA-W version running on the server, for example *INFRA-W v2.0.1*, with a link to its release notes on GitHub. The version also appears at the bottom of the settings navigation for every user.

## Users

**Settings → Users** lists all accounts with their role and second factor, and a **Locked** badge for locked accounts. Search by username, first or last name.

**Create new user** adds a local account: a username of 3-15 letters and digits, first and last name, and a password of at least 12 characters. Accounts from [LDAP](./ldap.md) and [OIDC](./oidc.md) are created at their first sign-in.

The actions menu of a user offers:

| Action | What it does |
|---|---|
| Change password | Local accounts only. Sets a new password and signs the account out everywhere. |
| Promote to admin / Demote to user | Changes the role. You cannot change your own role. |
| Reset two-factor authentication | Shown when the user has an authenticator app or passkeys. Removes both, for a user who lost the device; they set up new ones after signing in with the password. |
| Lock account / Unlock account | See [Locking accounts](#locking-accounts). |
| Login as user | Opens the application as that user after a confirmation. A banner shows *You are working as … on behalf of …* until you choose **Return to my account**. Not available for locked accounts. |
| Delete user | Deletes the account with all its personal data: hosts, folders, identities, snippets, scripts, tags, shortcuts, passkeys and API tokens. Items of organizations stay with the organization. Organizations the user owns pass to a manager, else to the longest-standing member; an organization without other members is deleted with its content. |

Every action is recorded in the [audit log](./organizations-and-audit.md#audit-log) under *Administration*; "Login as" is recorded under *Sign-in*.

### Locking accounts

A locked account keeps its data, memberships and hosts but cannot use INFRA-W:

- Locking signs the account out on every device and closes its connections.
- Every sign-in method refuses it: password, LDAP, OIDC and passkeys. The message *This account is locked* only appears after correct credentials, and the attempt is logged as a failed sign-in.
- "Login as" is not offered for it.

You cannot lock your own account, so at least one administrator always stays active. **Unlock account** lets the user sign in again.

### Signed-in devices

Below the user list, **Signed-in devices** shows every browser signed in to the instance: user, browser and system, last activity with its address, and sign-in time. Sessions opened with "Login as" name the administrator who opened them. **Sign out** ends one session; its browser tabs return to the sign-in page. The user can sign in again unless the account is locked.

**API tokens** lists every user's tokens with their access and expiry; **Revoke** stops a token at once.

### Passkeys

A passkey signs a user in with the fingerprint reader, face recognition or screen lock of their device (Touch ID, Windows Hello, a phone or a security key) instead of a password. Users add passkeys under **Settings → Account → Passkeys**; after a sign-in on a device that can hold one, INFRA-W offers once to set it up. **Sign in with passkey** on the sign-in page then asks for the fingerprint and signs in directly, without a second factor.

- Passkeys need HTTPS with a certificate the device trusts, and a host name. They do not work on an IP address or over plain HTTP.
- A passkey belongs to the host name it was created on. If INFRA-W moves to another host name, users add new passkeys there.
- A reverse proxy must pass the `Origin` request header through unchanged.
- "Login as" cannot add passkeys to the other account.

## Sign-in session lifetime

**Settings → Authentication → Sign-in session lifetime** sets for the whole instance:

| Setting | Range | Default |
|---|---|---|
| Sign out after inactivity | 1-720 hours | 12 hours |
| Maximum session age | 1-365 days | 30 days |

Changes apply to existing sessions within a minute; expired sessions are signed out in the browser as well. Terminal and desktop sessions count as activity.

## Your own devices and password

**Settings → Sign-in devices** lists the browsers signed in to your account. **Sign out** ends one of them; **Sign out all other devices** keeps only the current one.

**Settings → Account → Change password** (local accounts only) needs the current password and a new one of at least 12 characters. Changing it signs out your other devices. Accounts from LDAP or OIDC change their password at the identity provider.

## Credential vault

Stored credentials are encrypted with the server's [encryption key](./installation.md#encryption-key). The vault adds a key of your own on top for your **personal** identities: their passwords, SSH keys and passphrases can then only be read after you unlocked the vault in your current sign-in. An administrator, "Login as", an API token or a copy of the database with the server key cannot read them.

**Settings → Credential vault → Set up vault** asks for a recovery passphrase of at least 12 characters and moves your existing personal credentials into the vault. Keep the passphrase in your password manager: INFRA-W never receives it and cannot recover it.

| | |
|---|---|
| Unlock | Once per sign-in, with the recovery passphrase or with a passkey that unlocks the vault. INFRA-W asks when a connection, file transfer or change needs a vault credential; the lock in the header unlocks and locks by hand. The vault locks when you sign out, when the sign-in expires and when the server restarts. |
| Passkeys | Under **Passkeys** on the vault page, **Use to unlock** lets a passkey open the vault with your fingerprint. Signing in with that passkey then signs in and unlocks in one step. This needs a passkey kept in iCloud Keychain or Google Password Manager; other passkeys stay sign-in only. A passkey added while the vault is unlocked is set up for it automatically where the browser allows. |
| Change passphrase | With the vault unlocked. The new passphrase applies on all devices; passkeys keep working. |
| Turn off | With the vault unlocked; the credentials go back under the server key only. |
| Reset | For a lost passphrase when no passkey unlocks the vault: the vault and the secrets in it are deleted. Your identities stay and need their passwords and keys again. |

Identities of organizations are not part of anyone's vault, so every member can use them. Moving a personal identity into an organization takes it out of the vault.

The vault needs HTTPS, like passkeys.

### Passwords from Passbolt

An identity can take its password from an entry in [Passbolt](https://www.passbolt.com) instead of storing it in INFRA-W. When you connect, INFRA-W signs in to Passbolt as you and reads the secret of that one entry. Passbolt decides who may read an entry, and its own log shows each access.

**Administrators** set the server once under **Settings → Credential vault → Passbolt → Passbolt server** (an `https://` address the INFRA-W server can reach). INFRA-W remembers the server's key and shows its fingerprint; compare it with the one Passbolt shows. If the server's key changes later, sign-ins to Passbolt are refused until an administrator saves the address again.

**Users** link their Passbolt account on the same page with the vault unlocked:

| Field | Where to find it |
|---|---|
| Passbolt user ID | In Passbolt under **Users**, select yourself; the address ends with the ID. The whole address can be pasted. |
| Private key file | In Passbolt: **Profile → Keys inspector → Private**. |
| Passphrase of the key | Your Passbolt passphrase. |

INFRA-W signs in to Passbolt once to check them, then stores key and passphrase in your vault. They are only usable while your vault is unlocked, but they open every Passbolt entry you can see. A separate Passbolt user for INFRA-W, with only the needed entries shared, limits that.

Then create an identity under **Settings → Identities** with the authentication type **Password from Passbolt** and paste the address or ID of the entry. Such an identity works for SSH (password), RDP and VNC like any other; entries with a description or a TOTP alongside the password are supported.

- An identity of an organization can point to Passbolt too. Each member then needs their own linked Passbolt account, and reads the entry with their own Passbolt rights.
- A Passbolt account that asks for a second factor at sign-in cannot be used.
- Turning off or resetting the vault unlinks the Passbolt account; the identities stay.

## API tokens

Scripts and tools use the [API](./api-reference.md) with a token instead of your password. **Settings → API tokens → Create token** asks for:

| Field | Options |
|---|---|
| Name | What the token is for, shown in the list and in the audit log |
| Access | **Read only** (only reading requests) or **Read and write** |
| Expires after | 30, 90 or 365 days |

The token is shown once, right after creating it; INFRA-W only keeps a hash. It acts with your rights, and changes made with it name the token in the audit log. A token cannot see or change passwords, second factors, passkeys, sign-in devices or tokens (neither its own account's nor, for administrators, other users'), cannot use "Login as", cannot open the [credential vault](#credential-vault), and cannot open terminals, desktops or the file manager. It stops working when it expires, is revoked, or the account is locked or deleted.

## Status checks

**Settings → Status checks** controls the online/offline dots in the inventory:

- Servers are checked by opening a TCP connection to their address and port; Proxmox entries are asked through the Proxmox API.
- **Interval**: 10-300 seconds (default 30).
- Turned off, no host is contacted and every status shows as unknown.
- A host that stops answering or comes back can send a [notification](#notifications).

## Host keys

INFRA-W checks the host key of every SSH server (terminal, file manager and jump hosts):

- The first connection to an address and port trusts the key the server presents and records it.
- A later connection with a different key is refused with *The host key of … has changed*. Nothing is sent to the server, and the attempt is logged as *Host key changed*.

**Settings → Host keys** (administrators) lists the known keys with their servers, fingerprint and first and last use; changed keys come first. **Accept new key** trusts the presented key, for example after the server was reinstalled; only do this when you know why it changed. **Forget key** removes a key, and the next connection trusts whatever the host presents.

RDP servers are checked only when you pin their certificate, see [Workspace](./workspace.md#inventory).

## Notifications

**Settings → Notifications** (administrators) sends events to a webhook:

| Event | Sent when |
|---|---|
| A scheduled backup failed | A backup run by the schedule fails |
| An integration sync failed | A scheduled NetBox sync fails (a manual sync shows the error in the dialog) |
| A NetBox sync held back removals for review | See [Integrations](./integrations.md#removal-safeguard) |
| Hosts stopped answering | A status check finds hosts offline that were online |
| Hosts are reachable again | Such hosts answer again |

Each event is a JSON `POST`:

```json
{
  "source": "INFRA-W",
  "event": "hosts.offline",
  "time": "2026-09-30T08:15:00.000Z",
  "title": "Hosts offline",
  "message": "1 host stopped answering: web-01",
  "text": "Hosts offline: 1 host stopped answering: web-01",
  "details": { "hosts": [{ "name": "web-01", "address": "10.0.0.1" }] }
}
```

The `text` field suits Slack-style receivers (Slack, Mattermost, Google Chat); ntfy, Gotify, n8n or Teams workflows can read the rest. With a **Signing secret**, each request carries `X-INFRA-W-Signature: sha256=<HMAC-SHA256 of the body>`. The secret is stored encrypted and never shown again. **Send test** sends a test event. A failing webhook is logged and never stops the backup, sync or status check that triggered it.
