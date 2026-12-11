import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: '#fff' },
  center: { justifyContent: 'center', alignItems: 'center' },
  button: { backgroundColor: '#1a73e8', borderRadius: 8, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  textBox: { minHeight: 160, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, fontSize: 18, textAlignVertical: 'top' },
  note: { fontSize: 16, color: '#444' },
  warning: { fontSize: 16, color: '#b3261e' },
  demoLabel: { fontSize: 13, fontWeight: '700', color: '#b06000' },
  demoPanel: { borderWidth: 1, borderColor: '#f0c36d', borderRadius: 8, padding: 10, gap: 8, backgroundColor: '#fff8e1' },
  demoButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  demoButton: { borderWidth: 1, borderColor: '#b06000', borderRadius: 6, paddingVertical: 6, paddingHorizontal: 10 },
  link: { fontSize: 16, color: '#1a73e8', paddingVertical: 8 },
});
