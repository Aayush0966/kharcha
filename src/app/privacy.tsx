import { View } from 'react-native';

import { PrivacyPoints } from '../features/privacy/PrivacyPoints';
import { Illustration } from '../ui/Illustration';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { Txt } from '../ui/Text';

export default function PrivacyScreen() {
  return (
    <Screen header={<TopBar title="Privacy" />} testID="privacy-screen">
      <View style={{ alignItems: 'center', marginBottom: 8 }}>
        <Illustration name="privacy" width={240} />
      </View>
      <Txt variant="headline">What happens to your money data</Txt>
      <PrivacyPoints />
      <SectionHead title="What Kharcha never does" />
      <Txt variant="body" tone="inkSoft">
        It never sends a message, never reads contacts, call logs or location, never logs amounts or merchant names, and never
        treats a phone number as proof that a bank account is yours. Bank and wallet names are listed only to help you label your
        own accounts; Kharcha has no connection to any bank.
      </Txt>
    </Screen>
  );
}
