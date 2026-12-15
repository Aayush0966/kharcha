import { PhoneEditor } from '../features/phones/PhoneEditor';
import { Screen, TopBar } from '../ui/Screen';
import { Txt } from '../ui/Text';

export default function PhonesScreen() {
  return (
    <Screen header={<TopBar title="Phones & SIMs" />} testID="phones-screen">
      <Txt variant="body" tone="inkSoft">
        Banks text the number registered with them. If you carry two SIMs, list both and link each account to the SIM that gets its alerts.
      </Txt>
      <Txt variant="caption" tone="inkMuted">
        For exact wallet matching, add the full mobile number. The SIM receiving an alert only helps identify the source account.
      </Txt>
      <PhoneEditor />
    </Screen>
  );
}
