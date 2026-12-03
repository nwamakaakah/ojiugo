import { StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { space, type } from '../theme/tokens';
import { T } from './ui';

/**
 * Six underlined digit slots with one real input laid invisibly over the top of them — so a tap lands in the
 * input itself (the keyboard opens every time, even in Safari), long-press → Paste works, and the phone's
 * "from Mail / Messages" code suggestion fills it in.
 */
export function CodeInput({ value, onChange, length = 6, onFilled, autoFocus = true }: {
  value: string; onChange: (v: string) => void; length?: number;
  /** called once all the digits are in — typed, pasted or autofilled */
  onFilled?: (code: string) => void;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  const take = (t: string) => {
    const v = t.replace(/\D/g, '').slice(0, length);   // pasted "123 456" or "code: 123456" both work
    onChange(v);
    if (v.length === length) onFilled?.(v);
  };
  return (
    <View accessibilityLabel="verification code">
      <View style={styles.row} pointerEvents="none">
        {Array.from({ length }).map((_, i) => {
          const ch = value[i];
          const active = i === Math.min(value.length, length - 1);
          return (
            <View key={i} style={[styles.slot, {
              borderBottomColor: active ? colors.actionPrimary : colors.borderDefault,
              borderBottomWidth: active ? 2 : 1,
            }]}>
              <T v="title" style={styles.digit} color={ch ? colors.textDefault : colors.textDisabled}>{ch ?? '·'}</T>
            </View>
          );
        })}
      </View>
      <TextInput maxFontSizeMultiplier={1.2}
        value={value} autoFocus={autoFocus} maxLength={length + 8 /* room for a pasted code with spaces */}
        onChangeText={take}
        keyboardType="number-pad" inputMode="numeric" textContentType="oneTimeCode" autoComplete="one-time-code"
        autoCorrect={false} spellCheck={false} caretHidden selectionColor="transparent"
        style={[type.bodyMd as TextStyle, styles.overlay]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  // lined slots like the other fields, but tall with big digits — easy to read at arm's length
  slot: { flex: 1, height: 60, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: space.sm },
  digit: { fontSize: 30, lineHeight: 36 },
  // covers the slots; see-through but still a real, tappable field
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, color: 'transparent', opacity: 0.02, fontSize: 16 /* 16px stops iOS zooming in */ },
});
