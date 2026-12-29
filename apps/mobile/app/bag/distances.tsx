import { previewHistory } from '../../src/history-import';
import { useMemo, useState } from 'react';
import { Pressable, TextInput, Text, View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { previewTrackManCsv } from '@coopr/engine';
import { Body, Panel, ScanButton, ScanScreen, scan } from '../../src/bag-scan/chrome';
import { useLocalStore } from '../../src/local-store';
import { reviewSimulator } from '../../src/simulator-review';

function Distances() {
  const store = useLocalStore();
  const [mode, setMode] = useState<'file' | 'paste' | 'manual'>('file');
  const [csv, setCsv] = useState('');
  const [unit, setUnit] = useState<'yd' | 'm'>();
  const [club, setClub] = useState('');
  const [values, setValues] = useState('');
  const [distinct, setDistinct] = useState(false);
  const [stock, setStock] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(0);
  const [busy, setBusy] = useState(false);
  const source = useMemo(() => {
    if (mode !== 'manual') return csv;
    if (!club.trim() || !values.trim()) return '';
    const readings = values.trim().split(/[\s,]+/);
    if (readings.some((v) => !/^\d+(\.\d+)?$/.test(v)) || /[,"\r\n]/.test(club)) return '';
    return 'Club,Carry,Shot\n' + readings.map((v, i) => [club, v, i + 1].join(',')).join('\n');
  }, [csv, mode, club, values]);
  const history = source.trimStart().startsWith('{');
  const result = useMemo(
    () => (history ? previewHistory(source) : source ? previewTrackManCsv(source, unit) : null),
    [source, unit, history],
  );
  const plan = useMemo(
    () => reviewSimulator(result?.shots ?? [], store.clubs, store.shots, distinct),
    [result, store.clubs, store.shots, distinct],
  );
  const reset = () => {
    setDistinct(false);
    setStock(false);
    setSaved(0);
    setMessage('');
  };
  const choose = async () => {
    setBusy(true);
    try {
      const picked = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, base64: false });
      if (picked.canceled) return;
      const asset = picked.assets[0]!;
      const file = asset.file ?? new File(asset.uri);
      try {
        if (!/\.(csv|tsv|txt|json)$/i.test(asset.name) || !file.size || file.size > 1_000_000) throw Error();
        const text = await file.text();
        reset();
        setMode('file');
        setUnit(undefined);
        setCsv(text);
        setMessage(asset.name);
      } finally {
        if (
          !asset.file &&
          file instanceof File &&
          file.uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/') &&
          file.exists
        )
          file.delete();
      }
    } catch {
      reset();
      setCsv('');
      setMode('file');
      setMessage('Choose a readable JSON, CSV, TSV or TXT file up to 1 MB.');
    } finally {
      setBusy(false);
    }
  };
  const changeMode = (next: 'paste' | 'manual') => {
    reset();
    setMode(next);
    setUnit(undefined);
    setCsv('');
    setValues('');
    setClub('');
  };
  const submit = () => {
    const n = store.saveSimulator(
      result?.shots ?? [],
      stock,
      history ? 'history' : mode === 'manual' ? 'manual' : 'csv',
      distinct,
    );
    if (!n) {
      setMessage('Check the preview and try again.');
      return;
    }
    setSaved(n);
    setUnit(undefined);
    setMode('file');
    setCsv('');
    setValues('');
    setMessage('');
    setDistinct(false);
    setStock(false);
  };
  return (
    <ScanScreen title="Shot distances" backTo="/bag">
      <Text style={s.title}>Train your caddie</Text>
      <Body>Use individual simulator shots. Carry is where the ball lands. Total includes roll.</Body>
      <ScanButton label="Choose TrackMan file" disabled={busy} onPress={choose} />
      <View style={s.row}>
        {(['paste', 'manual'] as const).map((m) => (
          <Pressable
            key={m}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === m }}
            disabled={busy}
            onPress={() => changeMode(m)}
            style={[s.option, mode === m && s.selected]}
          >
            <Text style={s.label}>{m === 'paste' ? 'Paste CSV' : 'Enter carries'}</Text>
          </Pressable>
        ))}
      </View>
      {!!saved && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={s.label}>
            {store.roundSaveFailed
              ? 'Save failed'
              : store.roundSavePending
                ? 'Saving…'
                : saved + (saved === 1 ? ' shot' : ' shots') + ' saved on this device'}
          </Text>
          {store.roundSaveFailed ? (
            <ScanButton label="Retry save" onPress={() => void store.retryRoundSave()} />
          ) : (
            <Body>
              To test a club in practice, enter your current shot distance on a hole. Check that the club is in
              play.
            </Body>
          )}
          <ScanButton
            label="View bag"
            disabled={store.roundSavePending}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/bag'))}
          />
        </Panel>
      )}
      {!!message && <Body>{message}</Body>}
      {mode === 'paste' && (
        <TextInput
          accessibilityLabel="Simulator CSV"
          style={[s.input, { height: 132 }]}
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          value={csv}
          onChangeText={(v) => {
            reset();
            setCsv(v);
            setUnit(undefined);
          }}
          placeholder={'Club,Carry,Total\n7i,150,158'}
          placeholderTextColor={scan.muted}
        />
      )}
      {mode === 'manual' && (
        <>
          <TextInput
            accessibilityLabel="Club name"
            placeholder="Club name, e.g. 7i"
            maxLength={80}
            placeholderTextColor={scan.muted}
            style={s.input}
            value={club}
            onChangeText={(v) => {
              reset();
              setClub(v);
            }}
          />
          <Body>Enter each carry in order, separated by spaces. Use a decimal point. Include mishits.</Body>
          <TextInput
            accessibilityLabel="Measured carries"
            multiline
            placeholder="147 152 144 153 150"
            placeholderTextColor={scan.muted}
            style={s.input}
            maxLength={5000}
            value={values}
            onChangeText={(v) => {
              reset();
              setValues(v);
            }}
          />
          {!!club && !!values && !source && <Body>Check the club name and enter numbers only.</Body>}
        </>
      )}
      {(mode === 'manual' || result?.needsUnit || unit) && (
        <View style={s.row}>
          {(['yd', 'm'] as const).map((u) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: unit === u }}
              style={[s.option, unit === u && s.selected]}
              key={u}
              onPress={() => {
                setUnit(u);
                reset();
              }}
            >
              <Text style={s.label}>{u === 'yd' ? 'Yards' : 'Meters'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!source && !saved && (
        <Body>
          Choose COOPR history JSON or a CSV with Club and Carry or Total. Files stay on this device. Limit 1 MB.
        </Body>
      )}
      {result && (
        <Panel>
          <Text style={s.label}>
            {plan.shots.length} new {plan.shots.length === 1 ? 'shot' : 'shots'}
          </Text>
          {result.error && <Body>{result.error}</Body>}
          {plan.error && <Body>{plan.error}</Body>}
          {result.warnings.map((w) => (
            <Body key={w}>{w}</Body>
          ))}
          {!!plan.duplicate && (
            <Body>{plan.duplicate} possible {plan.duplicate === 1 ? 'repeat' : 'repeats'} excluded.{plan.ambiguous ? ` ${plan.ambiguous} ${plan.ambiguous === 1 ? 'has' : 'have'} ambiguous measurements or shot numbers.` : ''} Separate any new swings before confirming them.</Body>
          )}
          {(!!plan.duplicate || distinct) && (
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: distinct }}
              style={[s.option, distinct && s.selected]} onPress={() => { setDistinct(!distinct); setStock(false); }}>
              <Text style={s.label}>{distinct ? '✓ ' : ''}All matching rows are separate new swings. Include them.</Text>
            </Pressable>
          )}
          {plan.groups.map(({ club: c, carries, totalOnly, added }) => (
            <View key={c.id} style={s.group}>
              <Text style={s.label}>
                {c.label} · {added ? 'New · ' : ''}
                {c.slot === 'testing' ? 'Out of play' : 'In play'}
              </Text>
              {!!carries.length && (
                <Body>
                  {carries.length} {carries.length === 1 ? 'carry' : 'carries'} · {Math.min(...carries).toFixed(1)}
                  –{Math.max(...carries).toFixed(1)} yd
                </Body>
              )}
              {!!totalOnly && <Body>{totalOnly} total only · history</Body>}
            </View>
          ))}
        </Panel>
      )}
      {!!plan.shots.length && (
        <>
          <Body>
            {history
              ? 'Use these carries for tentative picks. Mark stock only if you know the swing type.'
              : 'One measured stock carry starts practice advice. Leave mixed swings unchecked for history only.'}
          </Body>
          <Pressable
            style={[s.option, stock && s.selected]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: stock }}
            onPress={() => setStock(!stock)}
          >
            <Text style={s.label}>{stock ? '✓ ' : ''}These were stock swings for each club</Text>
          </Pressable>
          <ScanButton
            disabled={busy}
            label={stock ? 'Save stock shots' : history ? 'Use for practice' : 'Save as history'}
            onPress={submit}
          />
        </>
      )}
    </ScanScreen>
  );
}

const s = StyleSheet.create({
  title: { color: scan.white, fontSize: 28, fontWeight: '800' },
  input: {
    minHeight: 56,
    color: scan.white,
    fontSize: 17,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: scan.muted,
  },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  option: {
    flexGrow: 1,
    minWidth: 110,
    minHeight: 56,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: scan.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  selected: { backgroundColor: '#204638', borderColor: scan.lime },
  label: { fontSize: 16, fontWeight: '700', color: scan.white, lineHeight: 23 },
  group: { borderTopWidth: 1, borderColor: scan.line, paddingVertical: 8, gap: 2 },
});

export default function FounderRoute() {
  return process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <Distances /> : null;
}
