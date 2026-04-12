import { useContext, useEffect, useRef } from 'react'
import * as Device from 'expo-device'
import { AuthorizationStatus, getMessaging } from '@react-native-firebase/messaging'
import useSiteContext from './useSiteContext'
import { FrappeConfig, FrappeContext } from 'frappe-react-sdk'

const messaging = getMessaging()

const useFirebasePushTokenListener = () => {

    const siteInfo = useSiteContext()

    const { call } = useContext(FrappeContext) as FrappeConfig

    // Track the last FCM token we successfully subscribed so we don't
    // re-subscribe on every re-render while still allowing retries after
    // a transient failure.
    const lastSubscribedToken = useRef<string | null>(null)

    useEffect(() => {
        if (!siteInfo) return

        let isMounted = true

        const subscribe = async (token: string) => {
            if (!isMounted) return
            if (!token) return
            if (lastSubscribedToken.current === token) return

            try {
                await call.post('raven.api.notification.subscribe', {
                    fcm_token: token,
                    environment: 'Mobile',
                    device_information: Device.deviceName,
                })
                lastSubscribedToken.current = token
            } catch (error) {
                // Leave lastSubscribedToken unset so the next trigger retries.
                console.warn('Failed to subscribe FCM token:', error)
            }
        }

        const registerInitialToken = async () => {
            try {
                const authorizationStatus = await messaging.requestPermission()
                if (
                    authorizationStatus !== AuthorizationStatus.AUTHORIZED &&
                    authorizationStatus !== AuthorizationStatus.PROVISIONAL
                ) {
                    return
                }
                const token = await messaging.getToken()
                await subscribe(token)
            } catch (error) {
                console.warn('Failed to register FCM token:', error)
            }
        }

        registerInitialToken()

        // Keep the backend in sync if FCM rotates the token while the app is
        // running. Without this, a refreshed token is silently dropped until
        // the user opens notification settings manually.
        const unsubscribeOnRefresh = messaging.onTokenRefresh((token) => {
            subscribe(token)
        })

        return () => {
            isMounted = false
            unsubscribeOnRefresh()
        }
    }, [siteInfo, call])
}

export default useFirebasePushTokenListener
