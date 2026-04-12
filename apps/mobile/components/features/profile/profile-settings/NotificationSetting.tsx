import { View } from 'react-native'
import BellOutlineIcon from '@assets/icons/BellOutlineIcon.svg'
import { useColorScheme } from '@hooks/useColorScheme'
import { Text } from '@components/nativewindui/Text'
import { Toggle } from '@components/nativewindui/Toggle'
import { useCallback, useContext, useEffect, useState } from 'react'
import { AuthorizationStatus, getMessaging } from '@react-native-firebase/messaging';
import { FrappeConfig, FrappeContext } from 'frappe-react-sdk'
import { toast } from 'sonner-native'
import * as Device from 'expo-device';

const messaging = getMessaging()

const NotificationSetting = () => {

    const { colors } = useColorScheme()
    const [enabled, setEnabled] = useState(false)

    const { call } = useContext(FrappeContext) as FrappeConfig

    useEffect(() => {
        messaging.hasPermission().then((hasPermission) => {
            setEnabled(hasPermission === AuthorizationStatus.AUTHORIZED)
        })
    }, [])

    const onToggle = useCallback(async (next: boolean) => {
        if (next) {
            try {
                const authorizationStatus = await messaging.requestPermission()
                if (
                    authorizationStatus !== AuthorizationStatus.AUTHORIZED &&
                    authorizationStatus !== AuthorizationStatus.PROVISIONAL &&
                    authorizationStatus !== AuthorizationStatus.EPHEMERAL
                ) {
                    toast.error('Notification permission was not granted. Enable it from your device settings to receive messages.')
                    setEnabled(false)
                    return
                }

                const token = await messaging.getToken()
                if (!token) {
                    toast.error('Failed to get a push token to subscribe.')
                    setEnabled(false)
                    return
                }

                await call.post('raven.api.notification.subscribe', {
                    fcm_token: token,
                    environment: 'Mobile',
                    device_information: Device.deviceName,
                })

                setEnabled(true)
                toast.success('Push notifications enabled.')
            } catch (error) {
                toast.error('Failed to enable push notifications.')
                setEnabled(false)
            }
            return
        }

        try {
            const token = await messaging.getToken()
            if (token) {
                await call.post('raven.api.notification.unsubscribe', {
                    fcm_token: token,
                })
            }
            setEnabled(false)
            toast.success('Push notifications disabled.')
        } catch (error) {
            toast.error('Failed to disable push notifications.')
        }
    }, [call])

    return (
        <View>
            <View className='flex flex-row py-2.5 px-4 rounded-xl justify-between bg-background dark:bg-card'>
                <View className='flex-row items-center gap-2'>
                    <BellOutlineIcon height={18} width={18} fill={colors.icon} />
                    <Text className='text-base'>Push Notifications</Text>
                </View>
                <Toggle value={enabled} onValueChange={onToggle} />
            </View>
        </View>
    )
}

export default NotificationSetting
