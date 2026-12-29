import { createRef, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MapView, { Marker, Polygon, Polyline } from 'react-native-maps';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LatLon } from '@coopr/domain';
import { colors, font } from '@coopr/tokens';
import { destinationPoint, distanceYards, shotBearing } from '@coopr/engine';
import type { HoleMapProps } from './hole-map-props';
import { HoleMap as AerialCanvas } from './hole-map-canvas';
import { Muted } from './ui';
import {
  FLAT_PITCH,
  PLAY_PITCH,
  flyoverWaypoints,
  hazardCallouts,
  lineLengthYards,
  mapTypeForPlatform,
  distanceToLineYards,
  originForHole,
  playCamera,
  teeViewCamera,
  yardageArcs,
  type MapCamera,
} from './hole-flyover-geo';
import { ON_HOLE_CORRIDOR_YARDS } from './events/green';

export type { HoleMapProps } from './hole-map-props';

function coords(ring: readonly LatLon[]) {
  return ring.map((point) => ({ latitude: point.lat, longitude: point.lon }));
}

function toNative(camera: MapCamera) {
  return {
    center: { latitude: camera.center.lat, longitude: camera.center.lon },
    pitch: camera.pitch,
    heading: camera.heading,
    altitude: camera.altitude,
    zoom: camera.zoom,
  };
}

const MARK_NAME = { front: 'Front', center: 'Center', back: 'Back' } as const;

export function HoleMap(props: HoleMapProps) {
  const viewId = props.playView?.id;
  // A detached map loses its own ref, even if the same hole is mounted again.
  const mapRef = useMemo(() => createRef<MapView>(), [viewId]);
  const [readyRef, setReadyRef] = useState<typeof mapRef | null>(null);
  const ready = readyRef === mapRef;
  const flyoverTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const flying = useRef(false);
  const [flash, setFlash] = useState<'front' | 'center' | 'back' | null>(null);
  const [angled, setAngled] = useState(true);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearFlyover = () => {
    flying.current = false;
    for (const timer of flyoverTimers.current) clearTimeout(timer);
    flyoverTimers.current = [];
  };

  // initialCamera is mount-only. Reset the native view, not the user's 2D/3D preference.
  // Cancel pending steps before they can move the replacement view.
  useLayoutEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
      clearFlyover();
    },
    [viewId],
  );

  const tee = props.line[0] ?? null;
  const pin = props.line.length > 1 ? props.line[props.line.length - 1]! : null;
  const bearing = props.orient?.bearing ?? shotBearing(props.line);
  const holeYards = props.playView?.modeledCardYards ?? lineLengthYards(props.line);
  const unmapped = props.playView?.modeledCardYards === null;
  // Play routes only use a fix the current hole green readout would accept.
  const gps = tee && pin && props.player && originForHole(props.player, tee, pin) === props.player
    && (!props.playView || distanceToLineYards(props.player, props.line) <= ON_HOLE_CORRIDOR_YARDS)
    ? props.player : null;
  const origin = gps ?? (unmapped ? null : tee);
  const arcBearing = gps && pin ? shotBearing([gps, pin]) : bearing;
  const arcLimit = gps && pin ? distanceYards(gps, pin) : holeYards;
  const hazardRings = useMemo(
    () =>
      props.hazardRings ?? [
        ...props.bunkers.map((ring) => ({
          kind: 'bunker' as const,
          ring,
          basis: props.featuresVerified ? ('osm' as const) : ('estimated' as const),
        })),
        ...props.hazards.map((ring) => ({
          kind: 'hazard' as const,
          ring,
          basis: props.featuresVerified ? ('osm' as const) : ('estimated' as const),
        })),
      ],
    [props.hazardRings, props.bunkers, props.hazards, props.featuresVerified],
  );
  const arcs = useMemo(
    () =>
      origin && arcBearing != null
        ? yardageArcs({
            origin,
            bearing: arcBearing,
            holeYards: arcLimit,
            driverCarryYards: props.driverCarryYards,
          })
        : [],
    [origin, arcBearing, arcLimit, props.driverCarryYards],
  );
  const callouts = useMemo(
    () =>
      origin
        ? hazardCallouts({
            from: origin,
            green: props.playView ? pin : null,
            rings: hazardRings,
            // Neither phone fixes nor modeled tee positions establish safe clearance.
            featuresVerified: !props.playView && props.featuresVerified === true,
          })
        : [],
    [origin, pin, hazardRings, props.featuresVerified, viewId],
  );

  const cameras = useMemo(() => {
    if (!tee || !pin || bearing == null) return null;
    return {
      play: playCamera({ tee, green: pin, bearing, holeYards, pitch: PLAY_PITCH }),
      flat: playCamera({ tee, green: pin, bearing, holeYards, pitch: FLAT_PITCH }),
      tee: teeViewCamera({ tee, bearing, holeYards }),
      flyover: flyoverWaypoints({ tee, green: pin, bearing, holeYards }),
    };
  }, [tee, pin, bearing, holeYards]);

  const moveCamera = (camera: MapCamera, durationMs: number) => {
    mapRef.current?.animateCamera(toNative(camera), { duration: durationMs });
  };

  // Let the native gesture own the camera. Replaying an async snapshot can undo a pan.
  const cancelFlyover = () => {
    if (mapRef.current && flying.current) clearFlyover();
  };

  const startFlyover = () => {
    if (!ready || !mapRef.current || !cameras) return;
    clearFlyover();
    flying.current = true;
    const [start, ...rest] = cameras.flyover;
    // react-native-maps treats a zero animation duration as its default duration.
    if (start) mapRef.current?.setCamera(toNative(start.camera));
    let elapsed = 0;
    rest.forEach((step, index) => {
      flyoverTimers.current.push(
        setTimeout(() => {
          if (!flying.current) return;
          moveCamera(step.camera, step.durationMs);
          if (index === rest.length - 1) {
            flyoverTimers.current.push(
              setTimeout(() => {
                flying.current = false;
              }, step.durationMs),
            );
          }
        }, elapsed),
      );
      elapsed += step.durationMs;
    });
    setAngled(true);
  };

  if (props.plate) return <AerialCanvas {...props} />;
  const points = [props.line, ...props.fairways, ...props.green, ...props.bunkers, ...props.hazards].flat();
  if (points.length === 0) return <Muted>This hole has no open geometry to draw.</Muted>;
  const lats = points.map((point) => point.lat);
  const lons = points.map((point) => point.lon);
  const bleed = props.bleed === true;
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lonSpan = Math.max(...lons) - Math.min(...lons);
  const span = Math.max(latSpan, lonSpan, 0.002);
  const latitudeDelta = Math.max(0.002, span * (bleed ? 1.65 : 1.7));
  const longitudeDelta = Math.max(0.002, span * (bleed ? 1.65 : 1.7));
  const latitude = (Math.min(...lats) + Math.max(...lats)) / 2;
  const longitude = (Math.min(...lons) + Math.max(...lons)) / 2;
  const region = { latitude, longitude, latitudeDelta, longitudeDelta };
  const initial = cameras ? toNative(angled ? cameras.play : cameras.flat) : null;
  const showControls = props.flyoverControls !== false && cameras != null;

  return (
    <View style={[styles.frame, bleed && styles.bleed, props.height != null ? { height: props.height } : styles.fill]}>
      <MapView
        key={viewId}
        ref={mapRef}
        onMapReady={() => { if (mapRef.current) setReadyRef(mapRef); }}
        style={styles.map}
        mapType={mapTypeForPlatform(Platform.OS)}
        {...(initial ? { initialCamera: initial } : { initialRegion: region })}
        rotateEnabled
        pitchEnabled
        onPress={(event) => {
          if (!mapRef.current) return;
          cancelFlyover();
          props.onTap({ lat: event.nativeEvent.coordinate.latitude, lon: event.nativeEvent.coordinate.longitude });
        }}
        onPanDrag={() => cancelFlyover()}
        onTouchStart={() => cancelFlyover()}
      >
        {props.fairways.map((ring, index) => (
          <Polygon
            key={`fairway-${index}`}
            coordinates={coords(ring)}
            fillColor="rgba(31,138,76,0.12)"
            strokeColor="rgba(255,255,255,0.42)"
            strokeWidth={1.5}
          />
        ))}
        {props.bunkers.map((ring, index) => (
          <Polygon
            key={`bunker-${index}`}
            coordinates={coords(ring)}
            fillColor="rgba(228,201,138,0.16)"
            strokeColor="rgba(255,255,255,0.55)"
            strokeWidth={1}
          />
        ))}
        {props.hazards.map((ring, index) => (
          <Polygon
            key={`hazard-${index}`}
            coordinates={coords(ring)}
            fillColor="rgba(200,16,46,0.16)"
            strokeColor="rgba(255,180,190,0.7)"
            strokeWidth={1.5}
          />
        ))}
        {props.green.map((ring, index) => (
          <Polygon
            key={`green-${index}`}
            coordinates={coords(ring)}
            fillColor="rgba(182,242,162,0.14)"
            strokeColor="rgba(255,255,255,0.62)"
            strokeWidth={1.5}
          />
        ))}
        {arcs.map((arc) => (
          <Polyline
            key={`${arc.kind}-${arc.yards}`}
            coordinates={coords(arc.points)}
            strokeColor={arc.kind === 'driver' ? '#C6F25A' : 'rgba(255,255,255,0.88)'}
            strokeWidth={arc.kind === 'driver' ? 3.5 : 2}
          />
        ))}
        {arcs.map((arc) => (
          <Marker
            key={`arc-label-${arc.kind}-${arc.yards}`}
            coordinate={{ latitude: arc.labelAt.lat, longitude: arc.labelAt.lon }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
          >
            <Text style={[styles.arcLabel, arc.kind === 'driver' && styles.driverLabel]}>{arc.label}</Text>
          </Marker>
        ))}
        {callouts.map((callout, index) => (
          <Marker
            key={`hazard-${callout.kind}-${index}-${callout.label}`}
            coordinate={{ latitude: callout.at.lat, longitude: callout.at.lon }}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={false}
          >
            <Text style={styles.hazardPill}>{callout.label}</Text>
          </Marker>
        ))}
        {props.marks
          ? (['front', 'center', 'back'] as const).map((key) => {
              const point = props.marks![key];
              const readout = flash === key ? props.markReadout?.[key] : null;
              return (
                <Marker
                  key={key}
                  coordinate={{ latitude: point.lat, longitude: point.lon }}
                  tracksViewChanges
                  anchor={{ x: 0.5, y: 0.5 }}
                  onPress={() => {
                    const text = props.markReadout?.[key];
                    if (!text || text === '—') return;
                    setFlash(key);
                    if (flashTimer.current) clearTimeout(flashTimer.current);
                    flashTimer.current = setTimeout(() => setFlash(null), 1400);
                  }}
                >
                  <View
                    style={styles.markWrap}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={props.markAccess?.[key] ?? MARK_NAME[key]}
                  >
                    <View style={styles.dot} />
                    {readout && readout !== '—' ? (
                      <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.readout}>
                        {readout}
                      </Text>
                    ) : null}
                  </View>
                </Marker>
              );
            })
          : null}
        {props.line.length > 1 ? <Polyline coordinates={coords(props.line)} strokeColor="rgba(255,255,255,0.78)" strokeWidth={2} /> : null}
        {props.ellipse && props.ellipse.length > 2 ? (
          <Polygon coordinates={coords(props.ellipse)} fillColor={props.ellipseColor ?? '#8AC926'} strokeColor={props.ellipseColor ?? '#8AC926'} strokeWidth={2} />
        ) : null}
        {props.ellipse && props.ellipse.length > 2 && props.ellipseCaption ? (
          (() => {
            const centroid = {
              lat: props.ellipse.reduce((sum, point) => sum + point.lat, 0) / props.ellipse.length,
              lon: props.ellipse.reduce((sum, point) => sum + point.lon, 0) / props.ellipse.length,
            };
            const pinPoint = props.line.length > 1 ? props.line[props.line.length - 1]! : null;
            const beside = pinPoint != null && distanceYards(centroid, pinPoint) < 22 ? pinPoint : null;
            const at = beside ? destinationPoint(centroid, beside.lon >= centroid.lon ? 270 : 90, 16) : centroid;
            return (
              <Marker
                coordinate={{ latitude: at.lat, longitude: at.lon }}
                anchor={beside ? { x: beside.lon >= centroid.lon ? 1 : 0, y: 0.5 } : { x: 0.5, y: 1.4 }}
                tracksViewChanges={false}
              >
                <Text style={styles.sampleMark}>{props.ellipseCaption}</Text>
              </Marker>
            );
          })()
        ) : null}
        {props.flight && props.flight.length > 1 ? <Polyline coordinates={coords(props.flight)} strokeColor="#FFFFFF" strokeWidth={3} /> : null}
        {props.dispersionLine.length > 1 ? <Polyline coordinates={coords(props.dispersionLine)} strokeColor={colors.white} strokeWidth={4} /> : null}
        {props.measure.length > 1 ? <Polyline coordinates={coords(props.measure)} strokeColor={colors.red} strokeWidth={3} /> : null}
      </MapView>
      {props.playView && (
        <View pointerEvents="none" style={styles.origin}>
          <Text style={styles.originLabel}>
            {gps ? 'From GPS · estimated' : unmapped ? 'Tee unmapped · overview' : 'From estimated tee'}
          </Text>
        </View>
      )}
      {showControls ? (
        <View pointerEvents="box-none" style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            disabled={!ready}
            accessibilityLabel={angled ? 'Switch to 2D overhead' : 'Switch to 3D angled view'}
            onPress={() => {
              if (!ready || !mapRef.current) return;
              clearFlyover();
              const next = !angled;
              setAngled(next);
              if (cameras) moveCamera(next ? cameras.play : cameras.flat, 350);
            }}
            style={styles.pill}
          >
            <Text style={styles.pillText}>{angled ? '3D' : '2D'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!ready}
            accessibilityLabel={unmapped ? 'Map start' : 'Tee View'}
            onPress={() => {
              if (!ready || !mapRef.current) return;
              clearFlyover();
              setAngled(true);
              if (cameras) moveCamera(cameras.tee, 450);
            }}
            style={styles.pill}
          >
            <Text style={styles.pillText}>{unmapped ? 'Map start' : 'Tee View'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!ready}
            accessibilityLabel="Flyover"
            onPress={startFlyover}
            style={styles.pill}
          >
            <Text style={styles.pillText}>Flyover</Text>
          </Pressable>
        </View>
      ) : null}
      {bleed ? null : (
        <View pointerEvents="none" style={styles.float}>
          <View>
            <Text style={styles.kicker}>Shot</Text>
            <Text style={styles.raw}>{props.rawLabel}</Text>
          </View>
          <View>
            <Text style={styles.kicker}>Plays like</Text>
            <Text style={styles.plays}>{props.playsLabel}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: '#F7F5F2' },
  bleed: { borderRadius: 0, borderWidth: 0 },
  fill: { flex: 1 },
  map: { flex: 1 },
  origin: { position: 'absolute', bottom: 6, alignSelf: 'center', backgroundColor: '#06101C', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  originLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  controls: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    zIndex: 3,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: 'rgba(6,16,28,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { color: '#FFFFFF', fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  arcLabel: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(6,16,28,0.86)',
    overflow: 'hidden',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontFamily: font.family,
    fontSize: 12,
    fontWeight: '800',
  },
  driverLabel: {
    color: '#0B1F3A',
    backgroundColor: '#C6F25A',
  },
  hazardPill: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(6,16,28,0.9)',
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.65)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontFamily: font.family,
    fontSize: 11,
    fontWeight: '800',
  },
  markWrap: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#0B1F3A',
  },
  sampleMark: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(6,16,28,0.96)',
    overflow: 'hidden',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontFamily: font.family,
    fontSize: 15,
    fontWeight: '700',
  },
  readout: {
    position: 'absolute',
    top: 28,
    color: '#FFFFFF',
    backgroundColor: 'rgba(11,31,58,0.92)',
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontFamily: font.family,
    fontSize: 13,
    fontWeight: '700',
  },
  float: {
    position: 'absolute',
    zIndex: 2,
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.navy,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  kicker: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  raw: { color: colors.navy, fontSize: 42, fontWeight: '800', lineHeight: 46 },
  plays: { color: colors.navy, fontSize: 42, fontWeight: '800', lineHeight: 46, textAlign: 'right' },
});
