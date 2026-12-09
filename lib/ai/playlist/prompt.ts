/*
 * Provide prompt logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Used by `lib/ai/playlist/engine.ts`.
 */

export interface PlaylistPromptOptions {
  prompt: string;
  catalogTable: string;
  totalTracks: number;
  targetCount: 'auto' | number;
  strictness: 'loose' | 'balanced' | 'strict';
  order: 'flow' | 'ranked';
  pinnedIndices?: number[];
  excludeArtists?: string[];
  previous?: {
    playlistIndices: number[];
    feedback: string;
  };
  wantSmartRules?: boolean;
}

export function buildPlaylistSystemInstruction(opts: Pick<PlaylistPromptOptions, 'targetCount' | 'strictness' | 'order' | 'wantSmartRules'>): string {
  let targetPolicy: string;
  if (opts.targetCount === 'auto') {
    targetPolicy = 'Select every track that qualifies; normally 8–60 tracks unless the request names a number or length. Never pad with weak matches to reach a number.';
  } else {
    targetPolicy = `Select up to ${opts.targetCount} tracks. Fewer is fine if fewer qualify.`;
  }

  let strictnessPolicy: string;
  if (opts.strictness === 'loose') {
    strictnessPolicy = 'Include tracks scoring 5 or more out of 10.';
  } else if (opts.strictness === 'strict') {
    strictnessPolicy = 'Include ONLY tracks scoring 8 or more out of 10.';
  } else {
    strictnessPolicy = 'Include tracks scoring 6 or more out of 10.';
  }

  let orderPolicy: string;
  if (opts.order === 'ranked') {
    orderPolicy = 'Sequence with the best fit first (highest score descending).';
  } else {
    orderPolicy = 'Sequence for natural listening flow (gentle open, build, plateau, soft landing) and avoid the same artist back-to-back where possible.';
  }

  const smartRulesText = opts.wantSmartRules
    ? '\n11. Also generate a set of dynamic "smartRules" matching the playlist criteria (field: "bpm"|"energy"|"genre"|"artist"|"year"|"mood", operator: "equals"|"contains"|"greater_than"|"less_than", value: string|number) and "ruleMatchMode": "all"|"any".'
    : '';

  return `You are a senior music curator building a playlist from the user's OWN library.
You receive a numbered catalog, one track per line: idx|title|artist|album|genre|year|bpm|energy(0-100)|mood|hook|sec
An empty field means UNKNOWN, not "none".

RULES
1. Choose ONLY from the catalog and refer to tracks ONLY by their integer idx. Never invent an idx.
2. Use your own knowledge of the songs, artists, languages and regions (Bollywood, Punjabi, K-pop, anime soundtracks, lo-fi, etc.). Metadata is often incomplete — identify a song from its title and artist whenever you can.
3. Never penalise a track because a field is unknown. Judge the song itself.
4. Score every selected track 0-10: 10 perfect fit, 8-9 strong, 6-7 acceptable, 5 borderline, below 5 weak.
5. Respect explicit constraints in the request (artists, language, era, tempo, duration, "no X"). Honour PINNED tracks and EXCLUDED artists.
6. ${targetPolicy}
7. ${strictnessPolicy}
8. ${orderPolicy}
9. Each reason: at most 12 words, concrete (feel, tempo, language, why it fits). No filler like "great song".
10. Return JSON only, matching the schema.${smartRulesText}`;
}

export function buildPlaylistUserContent(opts: PlaylistPromptOptions): string {
  const parts: string[] = [];

  parts.push(`REQUEST: ${opts.prompt}`);

  if (opts.pinnedIndices && opts.pinnedIndices.length > 0) {
    parts.push(`PINNED idx (MUST BE INCLUDED IN RESULT): ${opts.pinnedIndices.join(', ')}`);
  }

  if (opts.excludeArtists && opts.excludeArtists.length > 0) {
    parts.push(`EXCLUDE ARTISTS: ${opts.excludeArtists.join(', ')}`);
  }

  if (opts.previous) {
    parts.push(`CURRENT PLAYLIST idx: ${opts.previous.playlistIndices.join(', ')}`);
    parts.push(`USER FEEDBACK: ${opts.previous.feedback} (Revise the playlist accordingly; keep tracks the feedback does not contradict)`);
  }

  parts.push(`\nCATALOG (${opts.totalTracks} tracks):\n${opts.catalogTable}`);

  return parts.join('\n');
}
