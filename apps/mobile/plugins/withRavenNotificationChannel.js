/**
 * Local Expo config plugin that registers Raven's default Android
 * notification channel at native build time.
 *
 * Why this plugin exists:
 *   On Android 8+ (API 26) every notification must be posted to a channel that
 *   has been registered with the system. If no channel is registered, the app
 *   either does not appear under Settings > Notifications on a fresh install
 *   or posts notifications to the FCM "Miscellaneous" fallback channel.
 *
 *   @react-native-firebase/messaging intentionally leaves channel creation
 *   out of scope (see https://rnfirebase.io/messaging/usage), so we have to
 *   register the channel ourselves. We do it here instead of adding a new
 *   JS dependency (e.g. expo-notifications or @notifee/react-native) because
 *   raven wants to stay on the libraries already present on the main branch.
 *
 * What it does, at prebuild time:
 *   1. Injects `NotificationManager.createNotificationChannel(...)` into the
 *      generated `MainApplication.kt` so the channel is registered the first
 *      time the process starts.
 *   2. Adds the `com.google.firebase.messaging.default_notification_channel_id`
 *      meta-data entry to AndroidManifest.xml as a belt-and-suspenders default
 *      for FCM when the runtime layer is not involved.
 *
 * Runtime routing is handled by apps/mobile/firebase.json, which sets
 * `messaging_android_notification_channel_id` so RN Firebase posts incoming
 * FCM messages to this channel.
 *
 * The plugin is idempotent: running prebuild multiple times is a no-op once
 * the channel block is already present. It requires no new npm dependency:
 * `@expo/config-plugins` ships transitively with the `expo` package that is
 * already in package.json.
 */

const {
    AndroidConfig,
    createRunOncePlugin,
    withAndroidManifest,
    withMainApplication,
} = require('@expo/config-plugins')

const CHANNEL_ID = 'raven-default'
const CHANNEL_NAME = 'Messages'
const CHANNEL_DESCRIPTION = 'Notifications for Raven messages and mentions'

const META_DATA_NAME = 'com.google.firebase.messaging.default_notification_channel_id'

const CHANNEL_BLOCK_MARKER = '// raven-default notification channel (injected by withRavenNotificationChannel)'

const REQUIRED_IMPORTS = [
    'import android.app.NotificationChannel',
    'import android.app.NotificationManager',
    'import android.content.Context',
    'import android.os.Build',
]

const CHANNEL_BLOCK = `
        ${CHANNEL_BLOCK_MARKER}
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (notificationManager.getNotificationChannel("${CHANNEL_ID}") == null) {
                val channel = NotificationChannel(
                    "${CHANNEL_ID}",
                    "${CHANNEL_NAME}",
                    NotificationManager.IMPORTANCE_HIGH
                )
                channel.description = "${CHANNEL_DESCRIPTION}"
                channel.enableVibration(true)
                notificationManager.createNotificationChannel(channel)
            }
        }
`

function withRavenChannelMainApplication(config) {
    return withMainApplication(config, (modConfig) => {
        if (modConfig.modResults.language !== 'kt') {
            throw new Error(
                `withRavenNotificationChannel expected a Kotlin MainApplication but got "${modConfig.modResults.language}". ` +
                `Re-run "expo prebuild --clean" on Expo SDK 52+.`,
            )
        }

        let src = modConfig.modResults.contents

        // Add any missing imports immediately after the package declaration.
        const missingImports = REQUIRED_IMPORTS.filter((imp) => !src.includes(imp))
        if (missingImports.length > 0) {
            const importBlock = missingImports.join('\n') + '\n'
            src = src.replace(/^(package [^\n]+\n\n?)/m, `$1${importBlock}`)
        }

        // Inject the channel creation block right after `super.onCreate()`.
        if (!src.includes(CHANNEL_BLOCK_MARKER)) {
            const onCreateRegex = /(override fun onCreate\(\)\s*\{\s*\n\s*super\.onCreate\(\)\s*\n)/
            if (!onCreateRegex.test(src)) {
                throw new Error(
                    'withRavenNotificationChannel could not find `override fun onCreate() { super.onCreate() }` in MainApplication.kt',
                )
            }
            src = src.replace(onCreateRegex, `$1${CHANNEL_BLOCK}`)
        }

        modConfig.modResults.contents = src
        return modConfig
    })
}

function withRavenChannelManifest(config) {
    return withAndroidManifest(config, (modConfig) => {
        const application = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults)
        AndroidConfig.Manifest.addMetaDataItemToMainApplication(
            application,
            META_DATA_NAME,
            CHANNEL_ID,
        )
        return modConfig
    })
}

const withRavenNotificationChannel = (config) => {
    config = withRavenChannelMainApplication(config)
    config = withRavenChannelManifest(config)
    return config
}

module.exports = createRunOncePlugin(
    withRavenNotificationChannel,
    'raven-notification-channel',
    '1.0.0',
)
