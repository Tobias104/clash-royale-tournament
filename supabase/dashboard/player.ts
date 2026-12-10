const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } });

interface Card { name: string; iconUrls?: { medium?: string } }
interface Badge { name: string; level?: number; maxLevel?: number; iconUrls?: { large?: string } }
interface BattleSide { name?: string; crowns: number; cards?: Card[] }
interface Battle { battleTime: string; type?: string; team: BattleSide[]; opponent: BattleSide[] }
interface BadgeUrls { large?: string; medium?: string; small?: string }

const TAG = /^#?[0-9A-Za-z]{3,15}$/;
const enc = (t: string) => encodeURIComponent('#' + t.trim().toUpperCase().replace(/^#/, ''));
const pick = (u?: BadgeUrls) => u?.large ?? u?.medium ?? u?.small ?? null;

// Datos oficiales del jugador (API de Supercell, a través del proxy de RoyaleAPI). Lo que la API no entrega, no se inventa.
// Solo informa: nunca decide resultados.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { tag, clanTag } = (await req.json()) as { tag?: unknown; clanTag?: unknown };
    if (typeof tag !== 'string' || !TAG.test(tag.trim())) return json({ error: 'Tag inválido' });
    const headers = { Authorization: `Bearer ${Deno.env.get('CR_API_KEY')}` };
    const base = 'https://proxy.royaleapi.dev/v1';
    const wantsClan = typeof clanTag === 'string' && TAG.test(clanTag.trim());
    const [r, bl, cl] = await Promise.all([
      fetch(`${base}/players/${enc(tag)}`, { headers }),
      fetch(`${base}/players/${enc(tag)}/battlelog`, { headers }).catch(() => null),
      wantsClan ? fetch(`${base}/clans/${enc(clanTag as string)}`, { headers }).catch(() => null) : Promise.resolve(null),
    ]);
    if (!r.ok) return json({ error: r.status === 404 ? 'Jugador no encontrado' : `Error de la API (${r.status})` });
    const p = await r.json();

    let recent: { at: string; result: 'W' | 'L' | 'D'; crowns: number; opCrowns: number; op: string | null }[] | null = null;
    let crownDiff: number | null = null;
    let lastDeck: { at: string; cards: { name: string; icon: string | null }[] } | null = null;
    if (bl && bl.ok) {
      const all = (await bl.json()) as Battle[];
      recent = all.slice(0, 5).map((b) => {
        const me = b.team?.[0]?.crowns ?? 0;
        const op = b.opponent?.[0]?.crowns ?? 0;
        return { at: b.battleTime, result: me > op ? 'W' : me < op ? 'L' : 'D', crowns: me, opCrowns: op, op: b.opponent?.[0]?.name ?? null };
      });
      crownDiff = recent.reduce((a, x) => a + x.crowns - x.opCrowns, 0);
      const withCards = all.find((b) => (b.team?.[0]?.cards ?? []).length > 0);
      if (withCards) lastDeck = { at: withCards.battleTime, cards: (withCards.team[0].cards as Card[]).map((c) => ({ name: c.name, icon: c.iconUrls?.medium ?? null })) };
    }
    const badges = ((p.badges ?? []) as Badge[])
      .filter((b) => b.iconUrls?.large)
      .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
      .slice(0, 8)
      .map((b) => ({ name: b.name, level: b.level ?? null, maxLevel: b.maxLevel ?? null, icon: b.iconUrls!.large as string }));

    // Clan: si la organización cargó el código, se usa ese; si no, el clan actual del jugador
    let clan: { name: string; tag: string; badge: string | null } | null = p.clan ? { name: p.clan.name, tag: p.clan.tag, badge: pick(p.clan.badgeUrls) } : null;
    if (cl && cl.ok) { const c = await cl.json(); clan = { name: c.name, tag: c.tag, badge: pick(c.badgeUrls) ?? clan?.badge ?? null }; }

    return json({
      name: p.name,
      tag: p.tag,
      expLevel: p.expLevel,
      trophies: p.trophies,
      bestTrophies: p.bestTrophies,
      wins: p.wins,
      losses: p.losses,
      battleCount: p.battleCount,
      threeCrownWins: p.threeCrownWins,
      arena: p.arena?.name ?? null,
      clan,
      pathOfLegend: p.currentPathOfLegendSeasonResult
        ? { league: p.currentPathOfLegendSeasonResult.leagueNumber, trophies: p.currentPathOfLegendSeasonResult.trophies, rank: p.currentPathOfLegendSeasonResult.rank }
        : null,
      deck: ((p.currentDeck ?? []) as Card[]).map((c) => ({ name: c.name, icon: c.iconUrls?.medium ?? null })),
      lastDeck,
      badges,
      recent,
      crownDiff,
    });
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});
