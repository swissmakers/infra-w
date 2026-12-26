// The server answers in English, for scripts too. This list gives its messages the texts of the interface.
// The first entry that fits wins: plain strings are the server's own words, patterns also cover its libraries.
const MESSAGES = {
    "common.errors.invalidCredentials": ["Username or password incorrect"],
    "common.errors.invalidTwoFactor": ["Your provided code is invalid or has expired."],
    "common.errors.accountLocked": ["This account is locked"],
    "common.errors.internalAuthDisabled": ["No login method is enabled"],
    "common.serverMessages.tooManyAttempts": [/^Too many .* Try again later\.$/],
    "common.serverMessages.signedOut": ["Your session token is invalid", "The provided token is not valid", "Invalid token"],
    "common.serverMessages.signInExpired": ["Invalid or expired state"],
    "common.serverMessages.usernameTaken": ["This account already exists"],
    "common.serverMessages.usernameOtherMethod": ["This username belongs to another sign-in method"],
    "common.serverMessages.currentPasswordWrong": ["The current password is incorrect"],
    "common.serverMessages.passwordElsewhere": ["The password of this account is managed by its sign-in provider"],
    "common.serverMessages.notAsOtherUser": ["This cannot be changed while working as another user"],
    "common.serverMessages.lastAdministrator": ["You cannot delete the last admin account"],
    "common.serverMessages.notOwnAccount": ["You cannot lock your own account", "You cannot change your own role"],
    "common.serverMessages.noSecondFactor": ["The account has no second factor to reset"],
    "common.serverMessages.passkeyUnknown": ["This passkey is not registered"],
    "common.serverMessages.passkeyFailed": [/^No valid (authentication|registration) challenge found$/, /^(Authentication|Registration) verification failed$/],
    "common.serverMessages.passkeyAddress": ["Passkeys can only be used from the INFRA-W web page"],

    "common.serverMessages.userNotFound": ["User not found"],
    "common.serverMessages.alreadyMember": ["User is already a member of this organization"],
    "common.serverMessages.alreadyInvited": ["User already has a pending invitation"],
    "common.serverMessages.ownerFirst": ["As the owner, you cannot leave the organization. Transfer the ownership or delete it instead",
        "Cannot remove the organization owner", "Transfer the ownership to change the owner's role"],
    "common.serverMessages.newOwnerMember": ["The new owner must be an active member"],
    "common.serverMessages.managersOnly": [/^Only the owner and managers can /, "This organization only lets its owner and managers paste shared passwords"],
    "common.serverMessages.ownerOnly": [/^Only the owner can /],
    "common.serverMessages.sharingOff": ["Sharing sessions is turned off for this organization"],
    "common.serverMessages.sharingReadOnly": ["This organization only allows read-only sharing"],
    "common.serverMessages.shareGone": ["This share link has expired or was stopped", "Session is not being shared"],

    "common.serverMessages.folderIntoItself": ["Cannot move folder to its own subfolder"],
    "common.serverMessages.sameOrganization": ["Parent folder must be in the same organization", "Folder must belong to the same organization as the integration",
        "Cannot move a personal integration to an organization folder"],
    "common.serverMessages.ownIdentitiesOnly": ["Can only move your own personal identities"],
    "common.serverMessages.identityUnavailable": ["You don't have access to this identity", "No permission to access this identity",
        "One or more identities do not exist or you don't have access to them"],
    "common.serverMessages.identityNoPassword": ["Identity does not contain a password"],
    "common.serverMessages.noIdentity": ["No identity attached to session", "No identity configured"],
    "common.serverMessages.tagExists": ["A tag with this name already exists"],
    "common.serverMessages.shortcutTaken": [/^Key combination already in use/],
    "common.serverMessages.reasonRequired": ["Connection reason required"],
    "common.serverMessages.macAddress": ["No MAC address configured for this server", /^Invalid MAC address/, /macAddress/],
    "common.serverMessages.wakeUpOff": ["Wake-On-LAN is not enabled for this server", "Wake-On-LAN is only supported for server entries"],

    "common.serverMessages.hostKeyChanged": [/^The host key of (?<host>\S+) has changed/],
    "common.serverMessages.jumpHostUnusable": [/^Jump host .+ (is not an SSH server|does not exist)$/],
    "common.serverMessages.jumpHostIdentity": [/^No accessible identity for jump host (?<name>.+)$/],
    "common.serverMessages.jumpHostNoAnswer": [/^Timeout connecting to (?<name>.+)$/],
    "common.serverMessages.jumpHostFailed": [/^Port forward failed through (?<name>.+?): (?<reason>.+)$/],
    "common.serverMessages.jumpTargetFailed": [/^Port forward to target failed: (?<reason>.+)$/],
    "common.serverMessages.promptCancelled": ["The sign-in prompt was cancelled"],
    "common.serverMessages.promptClosed": ["The sign-in prompt was not answered in time", "The sign-in prompt is no longer open"],

    "common.vault.wrongPasskey": ["This passkey does not unlock the vault"],
    "common.serverMessages.vaultLocked": ["The vault is locked", "The vault was not unlocked"],
    "common.serverMessages.passboltMissing": ["No Passbolt server is set up"],
    "common.serverMessages.passboltLink": ["Link your Passbolt account under Settings → Credential vault to use this identity"],
    "common.serverMessages.passboltEntry": ["The Passbolt entry is not valid; paste its address or ID"],
    "common.serverMessages.passboltUser": ["The Passbolt user ID is not valid"],
    "common.serverMessages.passboltAddress": ["Passbolt answered with a redirect; check its address", "This address did not answer like a Passbolt server"],
    "common.serverMessages.passboltSecondFactor": ["Passbolt asks for a second factor, which INFRA-W cannot answer"],
    "common.serverMessages.passboltKey": ["This is not an OpenPGP private key"],
    "common.serverMessages.passboltPassphrase": ["The passphrase of the Passbolt key is not correct"],
    "common.serverMessages.passboltKeyChanged": ["The key of the Passbolt server has changed; an administrator has to confirm it in the settings"],
    "common.serverMessages.passboltKeyOther": ["Passbolt answered the sign-in with something this key cannot read"],
    "common.serverMessages.passboltNotProven": ["The Passbolt server did not prove its identity"],
    "common.serverMessages.passboltNoPassword": ["This Passbolt entry has no password"],
    "common.serverMessages.passboltFailed": [/^Passbolt (is not reachable|refused the request): (?<reason>.+)$/],

    "common.serverMessages.lastSignInMethod": ["At least one authentication provider must remain enabled", "Cannot delete the only enabled authentication provider"],
    "common.serverMessages.directoryPassword": ["A service-account password is required"],
    "common.serverMessages.directoryRefused": [/Code: 0x31/],
    "common.serverMessages.proxmoxNoAnswer": [/^Cannot reach Proxmox server at (?<address>\S+)$/, /^Proxmox server at (?<address>\S+) is not reachable$/],
    "common.serverMessages.proxmoxRefused": ["Invalid credentials for Proxmox server"],
    "common.serverMessages.proxmoxNoNodes": ["No nodes found for the specified Proxmox server."],
    "common.serverMessages.netboxUnexpected": [/^NetBox (pagination|returned an invalid inventory page)/],
    "common.serverMessages.storedSecretUnreadable": ["Integration credentials not found",
        "Integration credential could not be decrypted. Verify ENCRYPTION_KEY and re-enter credentials."],
    "servers.integrationDialog.connectionWorks": [/^(NetBox|Proxmox) connection successful$/],
    "servers.integrationDialog.syncDone": ["Proxmox sync completed"],
    "common.serverMessages.proxmoxSynced": [/^Integration synced successfully: (?<nodes>\d+) nodes, (?<machines>\d+) resources$/],
    "common.serverMessages.netboxSynced": [/^NetBox sync complete: created (?<created>\d+), updated (?<updated>\d+), deleted (?<deleted>\d+)\.$/],
    "common.serverMessages.netboxHeld": [/^NetBox sync held back (?<held>\d+) of (?<total>\d+) removals for review; created (?<created>\d+), updated (?<updated>\d+)\.$/],
    "common.serverMessages.webhookAnswer": [/^The webhook answered with HTTP (?<status>\d+)$/],
    "common.serverMessages.fingerprint": [/^"(?<value>.+)" is not a SHA-1 or SHA-256 fingerprint$/],

    "common.serverMessages.backupDamaged": ["The database in this backup is damaged", "Backup contains unsafe or unsupported entries", "Backup contains no restorable data"],
    "common.serverMessages.backupTooLarge": ["Backup exceeds the restore size limit"],
    "common.serverMessages.shareRefused": [/NT_STATUS_(LOGON_FAILURE|ACCESS_DENIED|WRONG_PASSWORD|ACCOUNT_\w+)/],
    "common.serverMessages.shareMissing": [/NT_STATUS_(BAD_NETWORK_NAME|OBJECT_NAME_NOT_FOUND|OBJECT_PATH_NOT_FOUND)/],

    "common.serverMessages.signInRefused": [/All configured authentication methods failed/],
    "common.serverMessages.keyUnreadable": [/Cannot parse privateKey/],
    "common.serverMessages.certificateUnknown": [/self.signed certificate|unable to verify the first certificate|unable to get (local )?issuer certificate|certificate has expired|certificate's altnames/i],
    "common.serverMessages.connectionRefused": [/ECONNREFUSED|NT_STATUS_CONNECTION_REFUSED|Connection refused/],
    "common.serverMessages.unknownHost": [/ENOTFOUND|EAI_AGAIN/],
    "common.serverMessages.unreachable": [/EHOSTUNREACH|ENETUNREACH|NT_STATUS_(HOST|NETWORK)_UNREACHABLE|No route to host/],
    "common.serverMessages.noAnswer": [/ETIMEDOUT|NT_STATUS_IO_TIMEOUT|\btime(d )?out\b/i, "The remote host did not answer in time"],
    "common.serverMessages.connectionLost": [/ECONNRESET|connection closed unexpectedly|Connection lost before handshake/],
    "servers.messages.connectionFailed": [/fetch failed$/],

    "common.serverMessages.filePermission": ["Permission denied"],
    "common.serverMessages.pathMissing": [/^(Path does not exist|Not found|No such file|File not found)$/],
    "common.serverMessages.pathExists": ["Already exists"],
    "common.serverMessages.pathInvalid": [/^Invalid paths?( format)?$/],
    "common.serverMessages.fileActionFailed": [/^Failed to (access|create|delete|rename|move|copy|change|get file|calculate|resolve|stat)\b/, /^(Checksum|Search) failed$/, "Failure"],
    "common.serverMessages.failedBecause": [/^(?:Connection failed|Connection error|SFTP failed|Operation failed|Shell|Test users failed): (?<reason>.+)$/,
        /^(?:Failed to (?:connect to NetBox API|connect to Proxmox cluster|sync integration|initiate OIDC login|process OIDC login)|NetBox (?:scheduled )?sync failed): (?<reason>.+)$/],

    "servers.messages.sessionGone": ["Session not found", "Session stream not available"],
    "common.serverMessages.noAccess": [/^You don't have (access|permission) to /, /^No access to this organization/, /^Access denied/, "Forbidden", "Admin access required",
        "You are not a member of this organization", "The vault of another user cannot be opened"],
    "common.serverMessages.alreadyDone": [/^The account is already /, /^TOTP is already /, "Two-factor authentication is already enabled",
        "The provided role is the same as the current role", "First time setup is already completed", "The vault is already set up", "The host key has not changed",
        "This entry is already tagged with this tag", "You are already signed in to this account", "You already own this organization"],
    "common.serverMessages.gone": [/ not found( in this organization| or disabled)?$/, / does not exist$/, "Integration not found for PVE entry"],
    "common.errors.generalError": ["Internal server error", /^An error occurred while /, /^Failed to (retrieve|update|stream|paste|send) /, "LDAP connection test failed",
        "The database snapshot could not be created", /^Server could not get /],

    // the checks of the forms on the server, worded by Joi
    "common.serverMessages.fieldMissing": [/^(?<field>\S+) is (?:required|not allowed to be empty)$/],
    "common.serverMessages.fieldShort": [/^(?<field>\S+) length must be at least (?<limit>\d+) characters long$/],
    "common.serverMessages.fieldLong": [/^(?<field>\S+) length must be less than or equal to (?<limit>\d+) characters long$/],
    "common.serverMessages.fieldLetters": [/^(?<field>\S+) must only contain alpha-numeric characters$/],
    "common.serverMessages.fieldMin": [/^(?<field>\S+) must be greater than or equal to (?<limit>\d+)$/],
    "common.serverMessages.fieldMax": [/^(?<field>\S+) must be less than or equal to (?<limit>\d+)$/],
    "common.serverMessages.fieldInvalid": [/^(?<field>\S+) (?:must (?:be|contain|have)|with value|contains|does not match|is not allowed) ?/],
};

export const matchServerMessage = (message) => {
    for (const [key, candidates] of Object.entries(MESSAGES)) {
        for (const candidate of candidates) {
            const match = typeof candidate === "string" ? candidate === message && {} : message.match(candidate);
            if (match) return { key, values: { ...match.groups } };
        }
    }
    return null;
};

export const serverText = (t, message) => {
    const match = message && matchServerMessage(message);
    if (!match) return message;
    const { key, values } = match;
    if (values.reason) values.reason = serverText(t, values.reason);
    if (values.field) {
        const field = values.field.split(".").pop();
        values.field = t(`common.labels.${field}`, { defaultValue: field });
    }
    return t(key, values);
};

export const OWN_MESSAGES = Object.values(MESSAGES).flat().filter(candidate => typeof candidate === "string");
export const TEXT_KEYS = Object.keys(MESSAGES);
