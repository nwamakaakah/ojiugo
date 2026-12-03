import { router } from 'expo-router';
import { Celebrate } from '../components/Celebrate';

// Quick Scribble / Saved Confirmation (Figma 2012:5190)
import { askOnceAfterSaving } from '../lib/reminders';
import { useEffect as useEffectAsk } from 'react';

export default function ScribbleSaved() {
  useEffectAsk(() => { const t = setTimeout(() => { askOnceAfterSaving(); }, 1800); return () => clearTimeout(t); }, []);
  return (
    <Celebrate title="scribble saved" sub="come back and make it a diary entry any time"
      primary={{ title: 'view scribble', onPress: () => router.replace('/scribbles') }}
      secondary={{ title: 'add another', outline: true, onPress: () => router.replace('/scribble') }} />
  );
}
