import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton } from '../components/PrimaryButton';
import { useApp } from '../lib/app-context';
import { monthName } from '../lib/dates';
import { loadMonthGameRecords, recordLocalGameScore } from '../lib/db';
import { resolveAvatarImageSource } from '../lib/media';
import { getContrastTextColor } from '../lib/theme';
import type { GameRecord } from '../lib/types';

interface Pipe {
  id: number;
  x: number;
  gapY: number;
  gapHeight: number;
  passed: boolean;
}

type GameMode = 'READY' | 'PLAYING' | 'GAME_OVER';

const STAGE_H = 440;
const GROUND_H = 48;
const BIRD_X = 84;
const BIRD_R = 21;
const PIPE_W = 54;
const GRAVITY = 1280;
const FLAP_VY = -375;

export default function GameScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const stageW = Math.min(370, Math.max(296, screenWidth - 36));

  const {
    theme,
    users,
    currentUser,
    partner,
    accessToken,
    syncNow,
  } = useApp();

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [mode, setMode] = useState<GameMode>('READY');
  const [score, setScore] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [records, setRecords] = useState<GameRecord[]>([]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Render snapshot driven by RAF
  const [birdY, setBirdY] = useState(STAGE_H * 0.44);
  const [birdTilt, setBirdTilt] = useState(0);
  const [wingPhase, setWingPhase] = useState(0);
  const [pipes, setPipes] = useState<Pipe[]>([]);
  const [groundOffset, setGroundOffset] = useState(0);
  const [flashAlpha, setFlashAlpha] = useState(0);

  const modeRef = useRef<GameMode>('READY');
  const scoreRef = useRef(0);
  const birdYRef = useRef(STAGE_H * 0.44);
  const birdVyRef = useRef(0);
  const wingRef = useRef(0);
  const pipesRef = useRef<Pipe[]>([]);
  const pipeIdRef = useRef(1);
  const spawnTimerRef = useRef(0.65);
  const groundRef = useRef(0);
  const flashRef = useRef(0);
  const stageWRef = useRef(stageW);

  useEffect(() => {
    stageWRef.current = stageW;
  }, [stageW]);

  const partnerAvatarSource = useMemo(
    () => resolveAvatarImageSource(partner?.avatar_url, accessToken),
    [partner?.avatar_url, accessToken],
  );

  useEffect(() => {
    setAvatarFailed(false);
  }, [partner?.avatar_url, accessToken]);

  const birdImageSource =
    partnerAvatarSource && !avatarFailed
      ? partnerAvatarSource
      : require('../../assets/images/logo.png');

  const partnerName = partner?.display_name ?? 'Velyeli';
  const currentMonthLabel = `${monthName(currentMonth)} ${currentYear}`;

  const loadRecords = useCallback(async () => {
    const rows = await loadMonthGameRecords(currentYear, currentMonth);
    setRecords(rows);
  }, [currentYear, currentMonth]);

  useFocusEffect(
    useCallback(() => {
      void loadRecords();
    }, [loadRecords]),
  );

  const persistGameOver = useCallback(
    async (finalScore: number) => {
      if (!currentUser) return;
      try {
        const res = await recordLocalGameScore(
          currentUser.id,
          currentYear,
          currentMonth,
          finalScore,
        );
        if (res.isNewBest && finalScore > 0) {
          setNewBest(true);
        }
        await loadRecords();
        void syncNow({ silent: true }).then(() => void loadRecords());
      } catch {
        // Mantiene el juego fluido incluso si falla la escritura.
      }
    },
    [currentUser, currentYear, currentMonth, loadRecords, syncNow],
  );

  const resetWorld = useCallback(() => {
    birdYRef.current = STAGE_H * 0.44;
    birdVyRef.current = 0;
    wingRef.current = 0;
    pipesRef.current = [];
    spawnTimerRef.current = 0.65;
    flashRef.current = 0;
    scoreRef.current = 0;
    setScore(0);
    setNewBest(false);
    setBirdY(STAGE_H * 0.44);
    setBirdTilt(0);
    setWingPhase(0);
    setPipes([]);
    setFlashAlpha(0);
  }, []);

  const triggerGameOver = useCallback(() => {
    if (modeRef.current === 'GAME_OVER') return;
    modeRef.current = 'GAME_OVER';
    setMode('GAME_OVER');
    flashRef.current = 0.55;
    setFlashAlpha(0.55);
    void persistGameOver(scoreRef.current);
  }, [persistGameOver]);

  const flap = useCallback(() => {
    if (modeRef.current === 'GAME_OVER') return;
    if (modeRef.current === 'READY') {
      resetWorld();
      modeRef.current = 'PLAYING';
      setMode('PLAYING');
    }
    birdVyRef.current = FLAP_VY;
    wingRef.current = 1;
  }, [resetWorld]);

  const restart = useCallback(() => {
    resetWorld();
    modeRef.current = 'PLAYING';
    setMode('PLAYING');
    birdVyRef.current = FLAP_VY;
    wingRef.current = 1;
  }, [resetWorld]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (ts: number) => {
      const dt = Math.min(0.035, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const currentMode = modeRef.current;
      const w = stageWRef.current;

      if (currentMode === 'READY') {
        groundRef.current = (groundRef.current + 56 * dt) % 36;
        const bobY = STAGE_H * 0.44 + Math.sin(ts / 260) * 8;
        birdYRef.current = bobY;
        setBirdY(bobY);
        setBirdTilt(0);
        setGroundOffset(groundRef.current);
      } else if (currentMode === 'PLAYING') {
        const speed = 136 + Math.min(58, scoreRef.current * 2.2);
        groundRef.current = (groundRef.current + speed * dt) % 36;

        birdVyRef.current += GRAVITY * dt;
        birdYRef.current += birdVyRef.current * dt;
        wingRef.current = Math.max(0, wingRef.current - dt * 5.2);

        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          const gapHeight = Math.max(116, 148 - scoreRef.current * 0.9);
          const minCenter = 68 + gapHeight / 2;
          const maxCenter = STAGE_H - GROUND_H - 68 - gapHeight / 2;
          const gapY =
            minCenter + Math.random() * Math.max(20, maxCenter - minCenter);
          pipesRef.current.push({
            id: pipeIdRef.current++,
            x: w + PIPE_W,
            gapY,
            gapHeight,
            passed: false,
          });
          spawnTimerRef.current = Math.max(1.22, 1.6 - scoreRef.current * 0.012);
        }

        const hitR = BIRD_R - 4;
        let crashed = false;
        for (const pipe of pipesRef.current) {
          pipe.x -= speed * dt;

          if (!pipe.passed && pipe.x + PIPE_W < BIRD_X) {
            pipe.passed = true;
            scoreRef.current += 1;
            setScore(scoreRef.current);
          }

          const withinX =
            BIRD_X + hitR > pipe.x && BIRD_X - hitR < pipe.x + PIPE_W;
          if (withinX) {
            const topEdge = pipe.gapY - pipe.gapHeight / 2;
            const bottomEdge = pipe.gapY + pipe.gapHeight / 2;
            if (
              birdYRef.current - hitR < topEdge ||
              birdYRef.current + hitR > bottomEdge
            ) {
              crashed = true;
              break;
            }
          }
        }

        pipesRef.current = pipesRef.current.filter((p) => p.x + PIPE_W > -12);

        if (birdYRef.current + hitR >= STAGE_H - GROUND_H) {
          birdYRef.current = STAGE_H - GROUND_H - hitR;
          crashed = true;
        } else if (birdYRef.current - hitR < 0) {
          birdYRef.current = hitR;
          birdVyRef.current = 0;
        }

        const tiltDeg = Math.max(
          -26,
          Math.min(54, (birdVyRef.current / 520) * 55),
        );

        setBirdY(birdYRef.current);
        setBirdTilt(tiltDeg);
        setWingPhase(wingRef.current);
        setPipes([...pipesRef.current]);
        setGroundOffset(groundRef.current);

        if (crashed) {
          triggerGameOver();
        }
      }

      if (flashRef.current > 0) {
        flashRef.current = Math.max(0, flashRef.current - dt * 2.8);
        setFlashAlpha(flashRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [triggerGameOver]);

  const leaderboard = useMemo(
    () =>
      users
        .map((user) => {
          const rec = records.find((r) => r.user_id === user.id);
          return {
            userId: user.id,
            name: user.display_name,
            bestScore: rec?.best_score ?? 0,
            gamesPlayed: rec?.games_played ?? 0,
          };
        })
        .sort((a, b) => b.bestScore - a.bestScore || b.gamesPlayed - a.gamesPlayed),
    [users, records],
  );

  const myBest = useMemo(() => {
    if (!currentUser) return score;
    const saved =
      records.find((r) => r.user_id === currentUser.id)?.best_score ?? 0;
    return Math.max(saved, score);
  }, [currentUser, records, score]);

  const onBackground = getContrastTextColor(theme.background_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.background_color }}
      edges={['top', 'bottom']}
    >
      <View style={{ flex: 1, paddingHorizontal: 18, paddingVertical: 10, gap: 14 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ gap: 2 }}>
            <Pressable
              onPress={() => router.back()}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={20} color={theme.primary_color} />
              <Text style={{ color: theme.primary_color, fontWeight: '700' }}>
                Inicio
              </Text>
            </Pressable>
            <Text
              style={{
                fontSize: 24,
                fontWeight: '800',
                color: onBackground,
                letterSpacing: -0.4,
              }}
            >
              Flappy {partnerName}
            </Text>
          </View>

          <View
            style={{
              backgroundColor: theme.surface_color,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: 'rgba(15, 23, 42, 0.08)',
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: theme.primary_color,
                textTransform: 'capitalize',
              }}
            >
              {currentMonthLabel}
            </Text>
          </View>
        </View>

        <View style={{ alignItems: 'center' }}>
          <Pressable
            onPressIn={flap}
            style={{
              width: stageW,
              height: STAGE_H,
              borderRadius: 26,
              overflow: 'hidden',
              backgroundColor: theme.secondary_color,
              borderWidth: 2,
              borderColor: `${theme.primary_color}55`,
              shadowColor: '#0F172A',
              shadowOpacity: 0.2,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 10 },
              elevation: 8,
            }}
          >
            {/* Upper sky tint */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: STAGE_H * 0.55,
                backgroundColor: theme.background_color,
                opacity: 0.72,
              }}
            />

            {/* Decorative clouds */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 46,
                left: 34,
                width: 68,
                height: 24,
                borderRadius: 12,
                backgroundColor: 'rgba(255,255,255,0.52)',
              }}
            />
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 96,
                right: 36,
                width: 82,
                height: 26,
                borderRadius: 13,
                backgroundColor: 'rgba(255,255,255,0.45)',
              }}
            />

            {/* Pipes */}
            {pipes.map((pipe) => {
              const topH = Math.max(0, pipe.gapY - pipe.gapHeight / 2);
              const bottomY = pipe.gapY + pipe.gapHeight / 2;
              const bottomH = Math.max(0, STAGE_H - GROUND_H - bottomY);
              return (
                <View key={pipe.id} pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <View
                    style={{
                      position: 'absolute',
                      left: pipe.x,
                      top: -6,
                      width: PIPE_W,
                      height: topH + 6,
                      borderBottomLeftRadius: 10,
                      borderBottomRightRadius: 10,
                      backgroundColor: theme.primary_color,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: pipe.x - 4,
                      top: Math.max(0, topH - 16),
                      width: PIPE_W + 8,
                      height: 16,
                      borderRadius: 7,
                      backgroundColor: theme.accent_color,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: pipe.x,
                      top: bottomY,
                      width: PIPE_W,
                      height: bottomH + 6,
                      borderTopLeftRadius: 10,
                      borderTopRightRadius: 10,
                      backgroundColor: theme.primary_color,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: pipe.x - 4,
                      top: bottomY,
                      width: PIPE_W + 8,
                      height: 16,
                      borderRadius: 7,
                      backgroundColor: theme.accent_color,
                    }}
                  />
                </View>
              );
            })}

            {/* Bird (Partner Avatar + animated wing) */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: BIRD_X - BIRD_R,
                top: birdY - BIRD_R,
                width: BIRD_R * 2,
                height: BIRD_R * 2,
                transform: [{ rotate: `${birdTilt}deg` }],
              }}
            >
              {/* Wing */}
              <View
                style={{
                  position: 'absolute',
                  left: -10,
                  top: BIRD_R - 5,
                  width: 18,
                  height: 11,
                  borderRadius: 6,
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1.5,
                  borderColor: theme.primary_color,
                  transform: [
                    { rotate: `${-22 + Math.sin(wingPhase * Math.PI) * 52}deg` },
                  ],
                }}
              />
              <View
                style={{
                  width: BIRD_R * 2,
                  height: BIRD_R * 2,
                  borderRadius: BIRD_R,
                  overflow: 'hidden',
                  borderWidth: 3,
                  borderColor: '#FFFFFF',
                  backgroundColor: theme.primary_color,
                }}
              >
                <Image
                  source={birdImageSource}
                  onError={() => setAvatarFailed(true)}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              </View>
            </View>

            {/* Ground strip */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: GROUND_H,
                backgroundColor: theme.surface_color,
                borderTopWidth: 5,
                borderTopColor: theme.primary_color,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  marginTop: 12,
                  marginLeft: -groundOffset,
                  gap: 18,
                }}
              >
                {Array.from({ length: 14 }).map((_, i) => (
                  <View
                    key={i}
                    style={{
                      width: 18,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: 'rgba(15, 23, 42, 0.08)',
                    }}
                  />
                ))}
              </View>
            </View>

            {/* Live score */}
            {mode === 'PLAYING' ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 22,
                  left: 0,
                  right: 0,
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    fontSize: 38,
                    fontWeight: '900',
                    color: '#FFFFFF',
                    textShadowColor: 'rgba(15, 23, 42, 0.45)',
                    textShadowOffset: { width: 0, height: 2 },
                    textShadowRadius: 6,
                  }}
                >
                  {score}
                </Text>
              </View>
            ) : null}

            {/* Collision flash */}
            {flashAlpha > 0 ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: `rgba(255,255,255,${flashAlpha})` },
                ]}
              />
            ) : null}

            {/* READY Overlay */}
            {mode === 'READY' ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: 'rgba(15, 23, 42, 0.34)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 20,
                  },
                ]}
              >
                <View
                  style={{
                    width: '88%',
                    backgroundColor: theme.surface_color,
                    borderRadius: 22,
                    padding: 20,
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 62,
                      height: 62,
                      borderRadius: 31,
                      overflow: 'hidden',
                      borderWidth: 3,
                      borderColor: theme.primary_color,
                    }}
                  >
                    <Image
                      source={birdImageSource}
                      style={{ width: '100%', height: '100%' }}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 19,
                      fontWeight: '800',
                      color: onSurface,
                      textAlign: 'center',
                    }}
                  >
                    ¡Vuela con {partnerName}!
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      color: mutedColor,
                      textAlign: 'center',
                    }}
                  >
                    Toca la pantalla para empezar y romper el récord del mes.
                  </Text>
                </View>
              </View>
            ) : null}

            {/* GAME OVER Overlay */}
            {mode === 'GAME_OVER' ? (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: 'rgba(15, 23, 42, 0.44)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 20,
                  },
                ]}
              >
                <View
                  style={{
                    width: '88%',
                    backgroundColor: theme.surface_color,
                    borderRadius: 22,
                    padding: 20,
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  {newBest ? (
                    <View
                      style={{
                        backgroundColor: '#FEF3C7',
                        paddingHorizontal: 12,
                        paddingVertical: 5,
                        borderRadius: 999,
                      }}
                    >
                      <Text
                        style={{
                          color: '#92400E',
                          fontWeight: '800',
                          fontSize: 12,
                        }}
                      >
                        🏆 ¡Nuevo récord del mes!
                      </Text>
                    </View>
                  ) : null}

                  <Text
                    style={{ fontSize: 20, fontWeight: '800', color: onSurface }}
                  >
                    ¡Buen intento!
                  </Text>

                  <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: theme.background_color,
                        borderRadius: 14,
                        padding: 10,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: mutedColor, fontWeight: '700' }}>
                        PUNTOS
                      </Text>
                      <Text
                        style={{
                          fontSize: 24,
                          fontWeight: '900',
                          color: theme.primary_color,
                        }}
                      >
                        {score}
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: theme.background_color,
                        borderRadius: 14,
                        padding: 10,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: mutedColor, fontWeight: '700' }}>
                        TU RÉCORD
                      </Text>
                      <Text
                        style={{
                          fontSize: 24,
                          fontWeight: '900',
                          color: theme.primary_color,
                        }}
                      >
                        {myBest}
                      </Text>
                    </View>
                  </View>

                  <View style={{ width: '100%' }}>
                    <PrimaryButton label="Jugar de nuevo" onPress={restart} />
                  </View>
                </View>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* Monthly Leaderboard */}
        <View
          style={{
            backgroundColor: theme.surface_color,
            borderRadius: 20,
            padding: 14,
            gap: 10,
            borderWidth: 1,
            borderColor: 'rgba(15, 23, 42, 0.06)',
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: '800',
              color: onSurface,
              textTransform: 'capitalize',
            }}
          >
            Récords de {currentMonthLabel}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {leaderboard.map((player, idx) => {
              const isLeader = idx === 0 && player.bestScore > 0;
              return (
                <View
                  key={player.userId}
                  style={{
                    flex: 1,
                    borderRadius: 16,
                    padding: 12,
                    gap: 4,
                    backgroundColor: isLeader
                      ? `${theme.primary_color}18`
                      : theme.background_color,
                    borderWidth: 1,
                    borderColor: isLeader
                      ? `${theme.primary_color}55`
                      : 'rgba(15, 23, 42, 0.06)',
                  }}
                >
                  <Text style={{ fontWeight: '800', color: onSurface, fontSize: 14 }}>
                    {isLeader ? '👑 ' : ''}
                    {player.name}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                    <Text
                      style={{
                        fontSize: 24,
                        fontWeight: '900',
                        color: theme.primary_color,
                      }}
                    >
                      {player.bestScore}
                    </Text>
                    <Text style={{ fontSize: 12, color: mutedColor }}>pts</Text>
                  </View>
                  <Text style={{ fontSize: 11, color: mutedColor }}>
                    {player.gamesPlayed} partida(s)
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
