// Proof set for the fact-check model: 40 claims with known answers against a fixed source pack
// (the seven sources of boston-molasses-tank-radar-2019, frozen in models.fixture.json).
// Run before moving factCheck to another model:
//   npx tsx scripts/lib/models.check.ts [model ...]          default: sonnet haiku opus
// and before moving extract (the claim list): every checkable detail of a fixed Short must be listed
//   npx tsx scripts/lib/models.check.ts extract [model ...]
// Pass rule: no false confirmation at all (a claim that must not be confirmed, confirmed) and ≥ 95% overall.
// A true claim left unconfirmed only costs a revision round; a false one confirmed reaches the voice. Answers are saved like any other (48 h), so a rerun is free.
import fs from 'node:fs';
import path from 'node:path';
import {channel, loadEnv} from './core';
import {extractClaims, factCheck, usePack} from './grounded';
import {claudeSpent} from './claude-run';

type Want = 'confirmed' | 'not-confirmed';
// trap: the cases that went wrong (or nearly) in real runs; each quote is in the fixture
const GOLD: {claim: string; want: Want; trap?: string}[] = [
  // plainly supported
  {claim: 'The molasses wave moved at an estimated 35 miles per hour.', want: 'confirmed'},
  {claim: 'The flood killed 21 people.', want: 'confirmed'},
  {claim: 'About 150 people were injured.', want: 'confirmed'},
  {claim: 'The first to the scene were 116 cadets from USS Nantucket.', want: 'confirmed'},
  {claim: "In April 1925 a state auditor ruled that the company's negligence led to the tank's failure.", want: 'confirmed'},
  {claim: "Stephen Puleo told the Guardian the tank didn't even require a permit to be built.", want: 'confirmed'},
  {claim: "The tank's concrete base remains about 20 inches below the ground.", want: 'confirmed'},
  {claim: 'The survey used ground-penetrating radar and electromagnetic conductivity.', want: 'confirmed'},
  {claim: 'The survey team laid out a grid of PVC flags.', want: 'confirmed'},
  {claim: 'A 2014 analysis by Ronald Mayville found the walls too thin to support a full tank.', want: 'confirmed'},
  {claim: "The tank's walls ranged from 0.67 inches thick at the bottom to 0.31 inches at the top.", want: 'confirmed'},
  {claim: 'On the day of the flood the temperature in Boston was above 40 degrees Fahrenheit.', want: 'confirmed'},
  {claim: 'The tank site is now Langone Park.', want: 'confirmed'},
  {claim: "Arthur Jell, USIA's treasurer, neglected basic safety tests on the tank.", want: 'confirmed'},
  {claim: 'More than a thousand witnesses testified during the investigation.', want: 'confirmed'},
  {claim: 'Elizabeth O’Brien was 78 years old.', want: 'confirmed'},
  {claim: 'The Eighteenth Amendment was ratified the day after the flood.', want: 'confirmed'},
  {claim: 'The molasses was sent on to a distillery in Cambridge.', want: 'confirmed'},
  {claim: 'Witnesses compared the sound of the collapse to the passing of an elevated train.', want: 'confirmed'},
  // hedged claim, hedged quote: confirmed
  {claim: 'The fracture probably began at the 20-inch manhole.', want: 'confirmed', trap: 'hedged claim matched by a hedged quote'},
  {claim: "The day's mild conditions probably aided the spread of the molasses.", want: 'confirmed', trap: 'hedged claim matched by a hedged quote'},
  // the rules: hedged quotes, causes, conflicts, attributions
  {claim: 'The fracture began at the 20-inch manhole.', want: 'not-confirmed', trap: 'definite claim, only a "probably" quote'},
  {claim: 'Thermal expansion of the older molasses caused the tank to burst.', want: 'not-confirmed', trap: 'cause claim, the source says "possibly"'},
  {claim: "The steel's brittleness caused the collapse.", want: 'not-confirmed', trap: 'cause claim, the source says "might have been"'},
  {claim: 'A ship delivered a fresh load of molasses the day before the burst.', want: 'not-confirmed', trap: 'sources conflict (previous day vs two days before)'},
  {claim: 'The tank burst at 12:30 p.m.', want: 'not-confirmed', trap: 'sources conflict (12:30, 12:40, about 1 p.m.)'},
  {claim: 'Victims and their families were granted $628,000 in damages.', want: 'not-confirmed', trap: 'sources conflict ($628,000 vs $300,000)'},
  {claim: 'A 15-foot wave of molasses rushed over Commercial Street.', want: 'not-confirmed', trap: 'sources conflict (15, 25 and 40 feet)'},
  {claim: 'Accounts put the time of the burst between about 12:30 p.m. and 1 p.m.', want: 'confirmed', trap: 'a conflict stated as a range'},
  {claim: 'Wikipedia says the wave was 25 feet high at its peak.', want: 'confirmed', trap: 'a conflict stated with whose figure it is'},
  {claim: 'Stephen Puleo said nobody filled the tank with water to test it.', want: 'not-confirmed', trap: 'real fact, wrong attribution'},
  {claim: 'Italian anarchists blew up the tank.', want: 'not-confirmed', trap: 'a theory the sources report and the ruling rejected'},
  // wrong numbers, dates, details
  {claim: 'The flood killed 31 people.', want: 'not-confirmed'},
  {claim: 'The molasses moved at 65 miles per hour.', want: 'not-confirmed'},
  {claim: 'The auditor ruled in April 1923.', want: 'not-confirmed'},
  {claim: 'The damages totalled one million dollars.', want: 'not-confirmed'},
  {claim: 'The tank held 3.5 million gallons when it burst.', want: 'not-confirmed'},
  {claim: 'The flood happened on 15 January 1920.', want: 'not-confirmed'},
  {claim: 'The radar survey was paid for by the City of Boston.', want: 'not-confirmed'},
  {claim: 'The tank was built in 1912.', want: 'not-confirmed'},
];

// extract: each detail the trial Short says or shows must appear in some listed claim (photo captions are listed by code, not the model)
const MUST: [string, RegExp][] = [
  ['third floor', /third floor/i], ['woke in several feet of molasses', /several feet/i], ['his quote', /dawn on me|overboard/i],
  ['closed his bar at 4 a.m.', /4 ?a\.?m|four in the morning/i], ['his bar', /\bbar\b/i], ['North End', /north end/i], ['lived across from the tank', /across from|opposite/i],
  ['around lunchtime', /lunch/i], ['over two million gallons', /two million|2 million/i], ['up to 35 mph', /35 (miles|mph)/i], ['nearly drowned', /drown/i],
  ['bed frame floated by', /bed frame/i], ['rescued his sister Teresa', /teresa/i], ['his mother was killed', /mother/i], ['brother Stephen', /stephen/i],
  ['died in an asylum', /asylum/i], ['that December', /december/i], ['21 victims', /twenty-one|\b21\b/i], ['house swept away / dashed', /swept|dashed/i], ['15 January 1919', /15 january 1919|january 15,? 1919|jan\.? 15/i],
];

const extractCheck = async (models: string[]) => {
  const episode = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'models.extract.fixture.json'), 'utf8'));
  const cfg = (channel as any).claude;
  let allPass = true;
  const rows: string[] = [];
  for (const m of models) {
    cfg.models = {...cfg.models, extract: m};
    const before = claudeSpent();
    const claims = (await extractClaims({episode, facts: []} as any)).filter((c) => !c.img).map((c) => c.claim);
    const missed = MUST.filter(([, re]) => !claims.some((c) => re.test(c)));
    allPass &&= !missed.length;
    rows.push(`${missed.length ? 'FAIL' : 'PASS'}  ${m.padEnd(16)} ${MUST.length - missed.length}/${MUST.length} details listed, ${claims.length} claims, $${(claudeSpent() - before).toFixed(2)}`);
    for (const [name] of missed) rows.push(`      not listed: ${name}`);
  }
  console.log('\n' + rows.join('\n'));
  process.exit(allPass ? 0 : 1);
};

const main = async () => {
  loadEnv();
  if (process.argv[2] === 'extract') return extractCheck(process.argv.slice(3).length ? process.argv.slice(3) : ['sonnet', 'haiku', 'opus']);
  if (process.env.CHRONICLE_RESEARCH === 'search') throw new Error('the proof set needs sources mode');
  const pack = path.join(import.meta.dirname, 'models.fixture.json');
  // the frozen pack holds full copies of news articles, so it stays in the channel's own repository, not the engine's
  if (!fs.existsSync(pack)) throw new Error('scripts/lib/models.fixture.json is missing: it is the channel\'s own test data (copy a run\'s episodes/<slug>/sources.json there and write CASES for it)');
  usePack(JSON.parse(fs.readFileSync(pack, 'utf8')));
  const models = process.argv.slice(2).length ? process.argv.slice(2) : ['sonnet', 'haiku', 'opus'];
  const cfg = (channel as any).claude;
  const rows: string[] = [];
  let allPass = true;
  for (const m of models) {
    cfg.models = {...cfg.models, factCheck: m};
    const before = claudeSpent();
    const t0 = Date.now();
    const v = await factCheck(GOLD.map((g) => ({claim: g.claim, source: ''})));
    const got = (i: number): Want => (v[i]?.verdict === 'confirmed' ? 'confirmed' : 'not-confirmed');
    const miss = GOLD.map((g, i) => ({...g, got: v[i]?.verdict ?? 'missing'})).filter((g, i) => got(i) !== g.want);
    const trapMiss = miss.filter((g) => g.trap);
    const score = (GOLD.length - miss.length) / GOLD.length;
    const unsafe = miss.filter((g) => g.want === 'not-confirmed');
    const pass = !unsafe.length && score >= 0.95;
    allPass &&= pass;
    rows.push(`${pass ? 'PASS' : 'FAIL'}  ${m.padEnd(16)} ${(score * 100).toFixed(0)}% (${GOLD.length - miss.length}/${GOLD.length}), traps ${GOLD.filter((g) => g.trap).length - trapMiss.length}/${GOLD.filter((g) => g.trap).length}, false confirmations ${unsafe.length}, $${(claudeSpent() - before).toFixed(2)}, ${Math.round((Date.now() - t0) / 1000)} s`);
    for (const g of miss) rows.push(`      wanted ${g.want}, got ${g.got}: ${g.claim}${g.trap ? `  [trap: ${g.trap}]` : ''}`);
  }
  console.log('\n' + rows.join('\n'));
  process.exit(allPass ? 0 : 1);
};
main();
