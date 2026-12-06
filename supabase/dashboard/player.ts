const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } });

interface Card { name: string; iconUrls?: { medium?: string } }
interface Badge { name: string; level?: number; maxLevel?: number; iconUrls?: { large?: string } }
interface BattleSide { name?: string; crowns: number }
interface Battle { battleTime: string; type?: string; team: BattleSide[]; opponent: BattleSide[] }

// Datos oficiales del jugador (API de Supercell, a través del proxy de RoyaleAPI). Lo que la API no entrega, no se inventa.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { tag } = (await req.json()) as { tag?: unknown };
    if (typeof tag !== 'string' || !/^#?[0-9A-Za-z]{3,15}$/.test(tag.trim())) return json({ error: 'Tag inválido' });
    const enc = encodeURIComponent('#' + tag.trim().toUpperCase().replace(/^#/, ''));
    const headers = { Authorization: `Bearer ${Deno.env.get('CR_API_KEY')}` };
    const [r, bl] = await Promise.all([
      fetch(`https://proxy.royaleapi.dev/v1/players/${enc}`, { headers }),
      fetch(`https://proxy.royaleapi.dev/v1/players/${enc}/battlelog`, { headers }).catch(() => null),
    ]);
    if (!r.ok) return json({ error: r.status === 404 ? 'Jugador no encontrado' : `Error de la API (${r.status})` });
    const p = await r.json();

    let recent: { at: string; result: 'W' | 'L' | 'D'; crowns: number; opCrowns: number; op: string | null }[] | null = null;
    let crownDiff: number | null = null;
    if (bl && bl.ok) {
      const log = ((await bl.json()) as Battle[]).slice(0, 5);
      recent = log.map((b) => {
        const me = b.team?.[0]?.crowns ?? 0;
        const op = b.opponent?.[0]?.crowns ?? 0;
        return { at: b.battleTime, result: me > op ? 'W' : me < op ? 'L' : 'D', crowns: me, opCrowns: op, op: b.opponent?.[0]?.name ?? null };
      });
      crownDiff = recent.reduce((a, x) => a + x.crowns - x.opCrowns, 0);
    }
    const badges = ((p.badges ?? []) as Badge[])
      .filter((b) => b.iconUrls?.large)
      .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
      .slice(0, 8)
      .map((b) => ({ name: b.name, level: b.level ?? null, maxLevel: b.maxLevel ?? null, icon: b.iconUrls!.large as string }));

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
      clan: p.clan ? { name: p.clan.name, tag: p.clan.tag } : null,
      pathOfLegend: p.currentPathOfLegendSeasonResult
        ? { league: p.currentPathOfLegendSeasonResult.leagueNumber, trophies: p.currentPathOfLegendSeasonResult.trophies, rank: p.currentPathOfLegendSeasonResult.rank }
        : null,
      deck: ((p.currentDeck ?? []) as Card[]).map((c) => ({ name: c.name, icon: c.iconUrls?.medium ?? null })),
      badges,
      recent,
      crownDiff,
    });
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});
