/* Soccer Performance Lab: formation-specific defending and pressing engine.
 *
 * Pure functions, no DOM. Used by the Training planner's "Defending & pressing studio" and
 * tested in Node (tests/defending-shape-engine.test.cjs).
 *
 * Coordinates are metres on a 105 x 68 m pitch from OUR point of view:
 *   x = 0 is our goal line, x = 105 the opponent's goal line (we attack left -> right),
 *   y = 0 is our left touchline, y = 68 our right touchline.
 *
 * The shapes are a rule-based coaching model (ball-oriented zonal defending: compact lines,
 * ball-side shift, nearest player presses, next player covers). They give clear starting
 * pictures to coach and adapt; they are not measured positions of any real team.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SPLDefendingShapes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const L = 105, W = 68;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* ---------------------------------------------------------------- formations
   * line: depth band; a role may use a different line per block (e.g. 4-3-3 wingers drop in a mid block).
   * y: lateral slot in a 68 m reference width (outermost players at about 10 / 58). */
  const FORMATIONS = {
    '4-4-2': {
      label: '4-4-2', outOfPossession: { high: '4-4-2', mid: '4-4-2', low: '4-4-2' },
      roles: [
        ['GK', 'GK', 34], ['LB', 'DEF', 10], ['LCB', 'DEF', 27], ['RCB', 'DEF', 41], ['RB', 'DEF', 58],
        ['LM', 'MID', 10], ['LCM', 'MID', 27], ['RCM', 'MID', 41], ['RM', 'MID', 58],
        ['LS', 'FWD', 28], ['RS', 'FWD', 40]
      ]
    },
    '4-3-3': {
      label: '4-3-3', outOfPossession: { high: '4-3-3', mid: '4-1-4-1', low: '4-5-1' },
      roles: [
        ['GK', 'GK', 34], ['LB', 'DEF', 10], ['LCB', 'DEF', 27], ['RCB', 'DEF', 41], ['RB', 'DEF', 58],
        ['DM', 'DM', 34], ['LCM', { high: 'MID', mid: 'MID', low: 'MID' }, 24], ['RCM', 'MID', 44],
        ['LW', { high: 'FWD', mid: 'MID', low: 'MID' }, 11], ['ST', 'FWD', 34], ['RW', { high: 'FWD', mid: 'MID', low: 'MID' }, 57]
      ]
    },
    '4-2-3-1': {
      label: '4-2-3-1', outOfPossession: { high: '4-2-3-1', mid: '4-4-1-1', low: '4-4-1-1' },
      roles: [
        ['GK', 'GK', 34], ['LB', 'DEF', 10], ['LCB', 'DEF', 27], ['RCB', 'DEF', 41], ['RB', 'DEF', 58],
        ['LDM', 'DM', 28], ['RDM', 'DM', 40], ['LW', { high: 'AM', mid: 'MID', low: 'MID' }, 10],
        ['CAM', 'AM', 34], ['RW', { high: 'AM', mid: 'MID', low: 'MID' }, 58], ['ST', 'FWD', 34]
      ]
    },
    '4-1-4-1': {
      label: '4-1-4-1', outOfPossession: { high: '4-1-4-1', mid: '4-1-4-1', low: '4-1-4-1' },
      roles: [
        ['GK', 'GK', 34], ['LB', 'DEF', 10], ['LCB', 'DEF', 27], ['RCB', 'DEF', 41], ['RB', 'DEF', 58],
        ['DM', 'DM', 34], ['LM', 'MID', 10], ['LCM', 'MID', 27], ['RCM', 'MID', 41], ['RM', 'MID', 58], ['ST', 'FWD', 34]
      ]
    },
    '4-3-1-2': {
      label: '4-3-1-2 (diamond)', outOfPossession: { high: '4-3-1-2', mid: '4-3-1-2', low: '4-3-1-2' },
      roles: [
        ['GK', 'GK', 34], ['LB', 'DEF', 10], ['LCB', 'DEF', 27], ['RCB', 'DEF', 41], ['RB', 'DEF', 58],
        ['DM', 'DM', 34], ['LCM', 'MID', 20], ['RCM', 'MID', 48], ['CAM', 'AM', 34], ['LS', 'FWD', 28], ['RS', 'FWD', 40]
      ]
    },
    '3-5-2': {
      label: '3-5-2', outOfPossession: { high: '3-5-2', mid: '5-3-2', low: '5-3-2' },
      roles: [
        ['GK', 'GK', 34], ['LCB', 'DEF', 21], ['CB', 'DEF', 34], ['RCB', 'DEF', 47],
        ['LWB', { high: 'MID', mid: 'DEF', low: 'DEF' }, 6], ['RWB', { high: 'MID', mid: 'DEF', low: 'DEF' }, 62],
        ['DM', 'DM', 34], ['LCM', 'MID', 22], ['RCM', 'MID', 46], ['LS', 'FWD', 28], ['RS', 'FWD', 40]
      ]
    },
    '3-4-3': {
      label: '3-4-3', outOfPossession: { high: '3-4-3', mid: '5-2-3', low: '5-4-1' },
      roles: [
        ['GK', 'GK', 34], ['LCB', 'DEF', 21], ['CB', 'DEF', 34], ['RCB', 'DEF', 47],
        ['LWB', { high: 'MID', mid: 'DEF', low: 'DEF' }, 6], ['RWB', { high: 'MID', mid: 'DEF', low: 'DEF' }, 62],
        ['LCM', 'DM', 28], ['RCM', 'DM', 40], ['LF', { high: 'FWD', mid: 'FWD', low: 'MID' }, 14],
        ['ST', 'FWD', 34], ['RF', { high: 'FWD', mid: 'FWD', low: 'MID' }, 54]
      ]
    }
  };

  /* Opponent build-up structures, in OUR coordinates (they attack toward x = 0).
   * dx is the distance in front of their centre-back line (toward our goal). */
  const OPPONENTS = {
    '4-3-3': {
      label: '4-3-3 build-up (back four, single pivot)', firstLine: ['LCB', 'RCB'], pivots: ['6'],
      roles: [['GK', -13, 34], ['RCB', 0, 22], ['LCB', 0, 46], ['RB', 13, 5], ['LB', 13, 63], ['6', 10, 34],
        ['8R', 23, 23], ['8L', 23, 45], ['RW', 36, 6], ['LW', 36, 62], ['9', 40, 34]]
    },
    '4-2-3-1': {
      label: '4-2-3-1 build-up (back four, double pivot)', firstLine: ['LCB', 'RCB'], pivots: ['6R', '6L'],
      roles: [['GK', -13, 34], ['RCB', 0, 22], ['LCB', 0, 46], ['RB', 12, 5], ['LB', 12, 63], ['6R', 11, 28],
        ['6L', 11, 40], ['RW', 32, 7], ['LW', 32, 61], ['10', 27, 34], ['9', 40, 34]]
    },
    '3-4-3': {
      label: 'Back-three build-up (3-4-3 / 3-2-5)', firstLine: ['RCB', 'CB', 'LCB'], pivots: ['6R', '6L'],
      roles: [['GK', -13, 34], ['RCB', 3, 15], ['CB', 0, 34], ['LCB', 3, 53], ['6R', 12, 27], ['6L', 12, 41],
        ['RWB', 24, 4], ['LWB', 24, 64], ['10R', 31, 23], ['10L', 31, 45], ['9', 40, 34]]
    }
  };

  const BLOCKS = {
    high: {
      label: 'High press', behindBall: 30, defMin: 28, defMax: 50, gaps: { DM: 8, MID: 14, AM: 21, FWD: 28 }, width: 44,
      pressZone: b => b.x >= 60, engage: 'in the opponent’s defensive third (from their goal kick and first pass)'
    },
    mid: {
      label: 'Mid block', behindBall: 33, defMin: 22, defMax: 37, gaps: { DM: 6, MID: 11, AM: 16, FWD: 22 }, width: 40,
      pressZone: b => b.x >= 38 && b.x <= 72, engage: 'around the halfway line (middle third)'
    },
    low: {
      label: 'Low block', behindBall: 22, defMin: 10, defMax: 19, gaps: { DM: 5, MID: 9, AM: 14, FWD: 18 }, width: 36,
      pressZone: b => b.x <= 42, engage: 'in our defensive third, protecting the box and the central channel'
    }
  };

  function lineOf(role, block) { const l = role[1]; return typeof l === 'string' ? l : l[block]; }

  function formationRoles(formation) {
    const f = FORMATIONS[formation];
    if (!f) throw new Error('Unknown formation: ' + formation);
    return f.roles;
  }

  /* ---------------------------------------------------------------- shape model */
  function shape(formation, block, ball) {
    const B = BLOCKS[block];
    if (!B) throw new Error('Unknown block: ' + block);
    const roles = formationRoles(formation);
    const b = { x: clamp(ball.x, 0, L), y: clamp(ball.y, 0, W) };
    const dl = clamp(b.x - B.behindBall, B.defMin, B.defMax);
    const yc = 34 + 0.55 * (b.y - 34);
    const scale = B.width / 48;
    const out = {};
    for (const r of roles) {
      const [id, , yBase] = r;
      const line = lineOf(r, block);
      if (line === 'GK') {
        out[id] = { id, line, x: block === 'high' ? clamp(dl - 20, 6, 24) : block === 'mid' ? clamp(dl - 17, 4, 16) : 3, y: 34 + 0.25 * (b.y - 34) };
        continue;
      }
      const gap = line === 'DEF' ? 0 : B.gaps[line];
      let x = dl + gap;
      // players in front of the back line never sit beyond the ball, except forwards who stay
      // as the first screen; when the ball is deep, lines squeeze toward the back line but keep spacing
      if (line !== 'DEF' && b.x < x + (line === 'FWD' ? 4 : 0)) x = Math.max(dl + gap * (line === 'FWD' ? 0.7 : 0.45), b.x - (line === 'FWD' ? 0 : 3));
      let y = yc + (yBase - 34) * scale;
      y += 0.12 * (b.y - y);                        // tuck toward the ball side
      out[id] = { id, line, x: clamp(x, 2, L - 2), y: clamp(y, 2, W - 2) };
    }
    return { positions: out, defensiveLine: dl };
  }

  /* Nearest-player press with cover, inside the block's pressing zone. */
  function pressRoles(formation, block, ball, positions) {
    const B = BLOCKS[block];
    const inZone = B.pressZone(ball);
    const eligibleLines = block === 'low' ? ['MID', 'DM', 'DEF', 'AM', 'FWD'] : ['FWD', 'AM', 'MID', 'DM'];
    const cands = Object.values(positions).filter(p => eligibleLines.includes(p.line));
    cands.sort((a, b) => dist(a, ball) - dist(b, ball));
    let presser = cands[0];
    if (block === 'low' && presser && presser.line === 'DEF') {
      // centrally, a midfielder steps out to the ball between the lines; the back line holds
      const mid = cands.find(p => ['MID', 'DM', 'AM'].includes(p.line));
      if (mid && dist(mid, ball) < dist(presser, ball) + 10) presser = mid;
    }
    // ball near the touchline: the wide player on that side presses (from inside), if the formation has one
    const wide = /^(LM|RM|LW|RW|LWB|RWB|LF|RF)$/;
    if (ball.y < 16 || ball.y > 52) {
      const onSide = p => (ball.y < 34 ? /^L/.test(p.id) : /^R/.test(p.id));
      const side = Object.values(positions).filter(p => wide.test(p.id) && onSide(p));
      side.sort((a, b) => dist(a, ball) - dist(b, ball));
      if (side[0] && dist(side[0], ball) < dist(presser, ball) + 14) presser = side[0];
      // deep in our third the full-back / wing-back on that side engages and the wide midfielder doubles
      const fb = Object.values(positions).find(p => /^(LB|RB|LWB|RWB)$/.test(p.id) && onSide(p));
      if (block === 'low' && ball.x < 35 && fb) presser = fb;
    }
    const coverCands = Object.values(positions).filter(p => p !== presser && p.line !== 'GK' && p.line !== 'FWD' && (p.x < ball.x + 2 || p.line === 'DEF'));
    coverCands.sort((a, b) => dist(a, ball) - dist(b, ball));
    const cover = coverCands[0] || null;
    return { inZone, presser: presser ? presser.id : null, cover: cover ? cover.id : null };
  }

  function applyPress(formation, block, ball, base) {
    const roles = pressRoles(formation, block, ball, base.positions);
    const pos = {};
    for (const [k, v] of Object.entries(base.positions)) pos[k] = { ...v };
    const toGoal = (p, d) => { const vx = 0 - p.x, vy = 34 - p.y, n = Math.hypot(vx, vy) || 1; return { x: p.x + vx / n * d, y: p.y + vy / n * d }; };
    if (roles.presser) {
      const p = pos[roles.presser];
      const gap = roles.inZone ? 1.8 : 8;          // press the ball, or screen at a distance outside the zone
      const t = toGoal(ball, gap);
      const inside = (34 - ball.y) * (roles.inZone ? 0.04 : 0.02);   // approach from inside to show play wide
      p.x = clamp(t.x, 1, L - 1); p.y = clamp(t.y + inside, 1, W - 1);
      p.role = roles.inZone ? 'press' : 'screen';
    }
    if (roles.cover && roles.inZone) {
      const c = pos[roles.cover];
      const t = toGoal(ball, 9);
      c.x = clamp(0.6 * t.x + 0.4 * c.x, 1, L - 1); c.y = clamp(0.6 * t.y + 0.4 * c.y, 1, W - 1);
      c.role = 'cover';
    }
    return { positions: pos, ...roles };
  }

  function opponentShape(opp, cbLineX, ball) {
    const o = OPPONENTS[opp];
    if (!o) throw new Error('Unknown opponent build-up: ' + opp);
    const out = {};
    // when they attack deep, their front players stop around our last line instead of running off the pitch
    const maxDx = Math.max(...o.roles.map(r => r[1]));
    const k = cbLineX - maxDx < 9 ? Math.max(0.2, (cbLineX - 9) / maxDx) : 1;
    for (const [id, dx, y] of o.roles) {
      const x = id === 'GK' ? Math.min(L - 4, Math.max(cbLineX + 13, 72)) : cbLineX - (dx > 0 ? dx * k : dx);
      out[id] = { id, x: clamp(x, 1, L - 1), y: clamp(y + 0.15 * ((ball ? ball.y : 34) - 34), 1, W - 1) };
    }
    return out;
  }

  /* ---------------------------------------------------------------- metrics */
  function compactness(positions) {
    const outfield = Object.values(positions).filter(p => p.line !== 'GK');
    const xs = outfield.map(p => p.x), ys = outfield.map(p => p.y);
    return { length: Math.max(...xs) - Math.min(...xs), width: Math.max(...ys) - Math.min(...ys) };
  }

  /* ---------------------------------------------------------------- scenarios
   * Each step: which opponent player has the ball, their phase depth, the coaching cue. */
  const PHASE_CB = { goalkick: 94, build: 86, progress: 70, attack: 50, final: 36 };
  function scenarioScript(block, opp) {
    const o = OPPONENTS[opp];
    const lcb = o.firstLine[0], rcb = o.firstLine[o.firstLine.length - 1];
    const fbR = o.roles.find(r => /^(RB|RWB)$/.test(r[0]))[0], fbL = o.roles.find(r => /^(LB|LWB)$/.test(r[0]))[0];
    const piv = o.pivots[0];
    if (block === 'high') return [
      { owner: 'GK', phase: 'goalkick', cue: 'Set the trap: front line narrow, blocking passes from the centre-backs into the pivot. Stay patient.' },
      { owner: lcb, phase: 'goalkick', cue: 'Ball to a centre-back: the nearest forward curves his run from inside to show play toward the touchline.' },
      { owner: fbR, phase: 'build', cue: 'TRIGGER (pass to the full-back): jump together. Use the touchline as an extra defender, lock the inside pass, cover behind.' },
      { owner: lcb, phase: 'build', cue: 'TRIGGER (back pass): everybody steps up 5–10 m as the ball travels backwards. Squeeze the space.' },
      { owner: 'GK', phase: 'goalkick', cue: 'Keep the pressure on the goalkeeper and force the long ball. Back line ready to win the second ball.' }
    ];
    if (block === 'mid') return [
      { owner: rcb === lcb ? lcb : rcb, phase: 'progress', cue: 'Hold the mid block: let them have the ball in front, block the central lanes, lines 10–12 m apart.' },
      { owner: fbL, phase: 'progress', cue: 'Ball goes wide: the whole block slides across. Wide midfielder engages, central players close the inside pass.' },
      { owner: piv, phase: 'progress', cue: 'Ball into the pivot: squeeze from front and behind. Do not let them turn.' },
      { owner: lcb, phase: 'build', cue: 'Switch toward the far side: shift together while the ball travels. Nobody chases alone.' },
      { owner: fbR, phase: 'progress', cue: 'TRIGGER (pass to the touchline): engage, trap on the side, deny the switch back.' }
    ];
    return [
      { owner: fbL, phase: 'attack', cue: 'Low block: two compact lines behind the ball, protect the box and the central channel. Forwards screen the pivot.' },
      { owner: o.roles.find(r => /^(LW|10L)$/.test(r[0]))[0], phase: 'final', cue: 'Ball into the wide forward: full-back pressures, wide midfielder doubles, centre-back covers. Keep the line.' },
      { owner: o.roles.find(r => /^(10|10R|8R)$/.test(r[0]))[0], phase: 'final', cue: 'Ball between the lines: the nearest midfielder steps in, the back line holds and the far side tucks in.' },
      { owner: o.roles.find(r => /^(RW|RWB)$/.test(r[0]))[0], phase: 'final', cue: 'Switch to the far side: slide across, block the cross, keep the box occupied (near post, centre, far post).' },
      { owner: fbR, phase: 'attack', cue: 'Ball recycled backwards: step out together, push the line to the edge of the box, keep the distances short.' }
    ];
  }

  function scenario(formation, block, opp) {
    const script = scenarioScript(block, opp);
    return script.map((s, i) => {
      const cb = PHASE_CB[s.phase];
      let oppPos = opponentShape(opp, cb, null);
      const ballOwner = oppPos[s.owner];
      const ball = { x: ballOwner.x - (s.owner === 'GK' ? 1 : 0.8), y: ballOwner.y };
      oppPos = opponentShape(opp, cb, ball);
      const own = oppPos[s.owner]; ball.x = own.x - 0.8; ball.y = own.y;
      const base = shape(formation, block, ball);
      const pressed = applyPress(formation, block, ball, base);
      return {
        index: i, cue: s.cue, trigger: /TRIGGER/.test(s.cue), ballOwner: s.owner, ball,
        ours: pressed.positions, theirs: oppPos, presser: pressed.presser, cover: pressed.cover,
        inZone: pressed.inZone, defensiveLine: base.defensiveLine, compactness: compactness(base.positions)
      };
    });
  }

  /* ---------------------------------------------------------------- who presses whom (high press) */
  function pressingPlan(formation, opp) {
    const f = FORMATIONS[formation], o = OPPONENTS[opp];
    const front = f.roles.filter(r => ['FWD', 'AM'].includes(lineOf(r, 'high'))).map(r => r[0]);
    const mids = f.roles.filter(r => ['MID', 'DM'].includes(lineOf(r, 'high'))).map(r => r[0]);
    const theirBack = o.firstLine, theirPivots = o.pivots;
    const notes = [];
    const fl = front.length, cb = theirBack.length;
    notes.push(`First line: you have ${fl} pressing player${fl === 1 ? '' : 's'} (${front.join(', ')}) against ${cb} centre-back${cb === 1 ? '' : 's'} (${theirBack.join(', ')}) and ${theirPivots.length} pivot${theirPivots.length === 1 ? '' : 's'}.`);
    if (fl < cb) {
      notes.push(`You are short in the first line (${fl}v${cb}). Plan: the nearest wide player jumps onto the wide centre-back on the ball side; the same-side full-back or wing-back pushes up onto the opponent’s wide player; the back line squeezes over. Alternative: press only one side and curve runs to cut the switch.`);
    } else if (fl > cb) {
      notes.push(`You have a spare player in the first line (${fl}v${cb}). Use the spare forward to screen the pivot${theirPivots.length > 1 ? 's' : ''} while the others press the centre-backs from inside out.`);
    } else {
      notes.push(`Numbers are even in the first line (${fl}v${cb}). Press the centre-backs with curved runs, but the pivot${theirPivots.length > 1 ? 's are' : ' is'} free: a central midfielder must step up and mark ${theirPivots.join(' / ')} tightly, or a forward drops into the cover shadow.`);
    }
    const centralMids = mids.filter(m => !/^(LM|RM|LWB|RWB)$/.test(m));
    if (theirPivots.length > centralMids.length - 1) {
      notes.push(`Their ${theirPivots.length} pivot${theirPivots.length > 1 ? 's' : ''} against your ${centralMids.length} central midfielder${centralMids.length === 1 ? '' : 's'}: someone must leave the back line protected. Agree who jumps and who stays as the screen in front of the centre-backs.`);
    }
    const wideOpp = o.roles.filter(r => /^(RB|LB|RWB|LWB)$/.test(r[0])).map(r => r[0]);
    const wideOurs = f.roles.filter(r => /^(LM|RM|LW|RW|LWB|RWB|LF|RF)$/.test(r[0])).map(r => r[0]);
    if (wideOurs.length) notes.push(`Wide trigger: when ${wideOpp.join(' or ')} receives, ${wideOurs.join(' / ')} press from inside (showing the line), the near central midfielder blocks the inside pass and the far side tucks in.`);
    else notes.push(`No natural wide players: when ${wideOpp.join(' or ')} receives, the nearest central midfielder shuttles out and the full-back stays ready for the ball in behind. Accept the switch and shift as a unit.`);
    return { front, mids, theirFirstLine: theirBack, theirPivots, notes };
  }

  /* ---------------------------------------------------------------- session builder */
  function practiceNumbers(players, keepers) {
    const outfield = Math.max(0, players - keepers);
    return { outfield, keepers };
  }

  function buildSession(opts) {
    const formation = opts.formation || '4-4-2', block = opts.block || 'mid', opp = opts.opponent || '4-3-3';
    const players = Math.max(8, Math.min(40, Number(opts.players) || 18)), keepers = Math.max(0, Math.min(4, Number(opts.keepers) || 2));
    const duration = Math.max(45, Math.min(150, Number(opts.duration) || 90));
    const F = FORMATIONS[formation], B = BLOCKS[block], O = OPPONENTS[opp];
    if (!F || !B || !O) throw new Error('Choose a formation, block and opponent build-up from the lists.');
    const plan = pressingPlan(formation, opp);
    const steps = scenario(formation, block, opp);
    const roleIds = F.roles.map(r => r[0]);
    const lines = id => lineOf(F.roles.find(r => r[0] === id), block);
    const frontUnit = roleIds.filter(id => ['FWD', 'AM'].includes(lines(id)));
    const midUnit = roleIds.filter(id => ['MID', 'DM'].includes(lines(id)));
    const backUnit = roleIds.filter(id => lines(id) === 'DEF');
    const n = practiceNumbers(players, keepers);
    const minutes = (() => { const r = [.15, .25, .30, .30].map(x => Math.round(x * duration)); r[3] += duration - r.reduce((a, b) => a + b, 0); return r; })();
    const shapeName = F.outOfPossession[block];
    const phaseOurs = [...frontUnit, ...midUnit];
    const phaseOppCount = Math.min(O.roles.length, phaseOurs.length + 2);
    const need = { p1: frontUnit.length + 2 + 3, p2: phaseOurs.length + phaseOppCount, p3: 22 };
    const fit = (needed) => n.outfield + n.keepers >= needed ? 'Full numbers available.' : `Needs about ${needed} players; with ${players} available, use mannequins or a coach as the missing opponents, or play it as an unopposed walkthrough first.`;
    const zone = B.engage;
    const drills = [
      {
        kind: 'Warm-up', title: `Pressing distances for the ${frontUnit.length === 1 ? 'lone forward' : 'front ' + frontUnit.length}`,
        minutes: minutes[0], area: '30 x 25 m', players: `${frontUnit.length} pressers + ${Math.min(5, Math.max(3, frontUnit.length + 2))} passers; rotate every 90 s`,
        roles: frontUnit, theirs: O.firstLine.concat(O.pivots).slice(0, 4),
        objective: `Curved runs, body shape and the pressing distance (arrive on the first touch, about 1–2 m) for ${frontUnit.join(', ')}.`,
        organisation: `Passers recreate their first line (${O.firstLine.join(', ')}) and pivot (${O.pivots.join(', ')}). Pressers start in the ${shapeName} front-line positions and react to each pass.`,
        rules: 'Passers must play within two touches. Pressers score a point for a forced back pass or a pass out of the area, two points for a regain.',
        coaching: ['Curve the run from inside to outside so the pass back inside is blocked (cover shadow).', 'Sprint while the ball travels, slow down for the last 2 m, stay on your feet.', 'Second presser takes the next pass, not the same player.'],
        progression: 'Add the pivot as a live passer; pressers must keep him in their cover shadow.', regression: 'Bigger area or passive passers (walk-through speed).',
        animationSteps: [0, 1, 2], fit: fit(need.p1)
      },
      {
        kind: 'Unit press', title: `${shapeName} unit press: front ${frontUnit.length + midUnit.length} vs their build-up`,
        minutes: minutes[1], area: block === 'low' ? 'Our half, full width' : 'Opponent half to halfway, full width',
        players: `Our ${phaseOurs.length} (${phaseOurs.join(', ')}) against ${phaseOppCount} build-up players + GK`, roles: phaseOurs,
        theirs: O.roles.map(r => r[0]).slice(0, phaseOppCount + 1),
        objective: `Press as connected units in the ${shapeName}: who presses, who covers, who balances when the ball moves.`,
        organisation: `Opponents build from their goalkeeper in a ${O.label}. They score by passing into one of three gates on the halfway line; we score by regaining and shooting within 8 s.`,
        rules: `Pressing zone: ${zone}. Coach calls the trigger words: "pass to full-back", "back pass", "bad touch", "receiver facing own goal".`,
        coaching: plan.notes.slice(0, 3),
        progression: 'Remove the coach calls: players must recognise and call the trigger themselves.', regression: 'Freeze on each trigger and walk the shift before playing live.',
        animationSteps: [0, 1, 2, 3], fit: fit(need.p2)
      },
      {
        kind: 'Phase of play', title: `${B.label} phase: ${shapeName} against a ${O.label.split(' (')[0]}`,
        minutes: minutes[2], area: block === 'high' ? 'Two-thirds of the pitch' : 'Full width, from our goal to 10 m into their half',
        players: `${Math.min(11, Math.floor(n.outfield / 2) + 1)} + GK v ${Math.min(11, Math.ceil(n.outfield / 2))} + GK (scale down from 11v11)`, roles: roleIds, theirs: O.roles.map(r => r[0]),
        objective: `Defend as a whole team in a ${B.label.toLowerCase()}: line distances, ball-side shift and the agreed pressing triggers.`,
        organisation: `Full ${shapeName} against their build-up. Restart every attack from their goalkeeper (high press) or from their centre-back at halfway (mid / low block).`,
        rules: `Measure it: team length about ${steps[0].compactness.length.toFixed(0)} m and width about ${steps[0].compactness.width.toFixed(0)} m in the starting picture. Defensive line no deeper than ${steps[0].defensiveLine.toFixed(0)} m from our goal when the ball is with their centre-back.`,
        coaching: ['Distances between lines 10–12 m; the whole team moves while the ball travels.', 'Nearest player presses, next player covers at an angle, far side tucks in (press, cover, balance).', 'After a regain: first look forward. If it is closed, secure the ball and re-organise.'],
        progression: 'Add a transition: after a regain, attack the big goal within 10 s; if we lose it, counter-press for 5 s.', regression: 'Shadow play: walk the shape against coach-moved opponents before going live.',
        animationSteps: [0, 1, 2, 3, 4], fit: fit(need.p3)
      },
      {
        kind: 'Game', title: `Conditioned game: win it in the ${block === 'high' ? 'front third' : block === 'mid' ? 'middle third' : 'box area and break out'}`,
        minutes: minutes[3], area: players >= 18 ? 'Three-quarter pitch' : 'Half pitch with two goals',
        players: `${Math.floor(n.outfield / 2)}v${Math.ceil(n.outfield / 2)} + keepers`, roles: roleIds, theirs: O.roles.map(r => r[0]),
        objective: 'Transfer the pressing picture into a free game.',
        organisation: 'Normal game; both teams set up as in the match plan.',
        rules: block === 'high' ? 'A regain in the front third followed by a shot within 10 s counts double.' : block === 'mid' ? 'Bonus point for a regain in the middle third after a wide trigger.' : 'Bonus point for a regain followed by a pass into the forward within 5 s.',
        coaching: ['Coach less; observe whether the triggers are recognised.', 'Count regains per third and note the first player to react.', 'End with a 2-minute player debrief: one thing that worked, one to fix.'],
        progression: 'Add a scoring rule for the opponent if they play through the middle line (keeps the block honest).', regression: 'Reduce the pitch length so the block is easier to keep compact.',
        animationSteps: [0, 1, 2, 3, 4], fit: fit(need.p3)
      }
    ];
    return {
      id: 'def-' + formation + '-' + block + '-' + opp, title: `${F.label} ${B.label.toLowerCase()} against a ${O.label.split(' (')[0]}`,
      formation, block, opponent: opp, shapeName, duration, players, keepers,
      objective: `Defend in a ${B.label.toLowerCase()} from a ${F.label} (out of possession: ${shapeName}), engaging ${zone}.`,
      plan, steps, drills, sources: relevantSources(formation, block, opp)
    };
  }

  /* ---------------------------------------------------------------- public sources
   * Summaries are written independently; the linked pages hold the original session (many with video
   * and diagrams). Inclusion is not an endorsement by the source. */
  const SOURCES = [
    { id: 'wilson-unit', title: 'Defending as a unit', who: 'Belinda Wilson, FIFA Women’s Football Technical Expert', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/defending-as-a-unit.php', tags: ['high', 'mid', 'unit'], summary: 'Rondo, positioning game and coached / uncoached 8v8: press to stop the forward pass, second and third defenders cover.' },
    { id: 'johnson-principles', title: 'Defending principles: high press and mid-block', who: 'Michael Johnson, England U-18 assistant coach', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/johnson-defending-principles.php', tags: ['high', 'mid', 'unit', 'phase'], summary: 'Unit-by-unit phases (forwards, centre-backs, full-backs) building to 11v11; nearest midfielders press while the far ones tuck in.' },
    { id: 'chiba-mid', title: 'Foundations for defending in a mid-block', who: 'Saïd Chiba', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/chiba_said-defending-in-a-mid-block.php', tags: ['mid', '4-2-3-1', 'unit'], summary: 'Patient, compact block that protects the central channel and moves as one; finishes with 4-2-3-1 v 4-2-3-1 free play.' },
    { id: 'nec-u15', title: 'NEC Nijmegen U-15: compactness and pressing', who: 'NEC Nijmegen academy', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/clubs-and-academies/dutch-academies/nec-nijmegen-u15-foundations-for-defensive-compactness-and-pressing.php', tags: ['mid', 'high', 'unit', 'phase'], summary: 'Compact block that forces play backwards, presses with clear timing and counters after the regain; 5v4 to 8v8 to 11v11.' },
    { id: 'nec-u19', title: 'NEC Nijmegen U-19: denying central progression, 4-4-2 v 4-3-3', who: 'NEC Nijmegen academy', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/clubs-and-academies/dutch-academies/nec-nijmegen-u19-denying-central-progression-in-a-4-4-2-versus-a-4-3-3.php', tags: ['mid', '4-4-2', 'vs-4-3-3', 'phase'], summary: 'From a 2-2-2 to a 2-4-2 to the full 4-4-2: one striker presses while the other screens the central lane, triggers on bad touch or back pass.' },
    { id: 'mexico-u15g', title: 'Mexico U-15 girls: defensive shifting and organised pressing', who: 'Mexico youth national team staff', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/youth-national-teams/mexico-u15-girls-/defensive-shifting-and-organised-pressing.php', tags: ['high', 'back-three', '3-5-2', '3-4-3', 'vs-4-3-3'], summary: 'A 3-4-1-2 high press with player-to-player references against a 4-3-3, working in channels before the 11v11.' },
    { id: 'diabate-low', title: 'Collective ball recovery in a low block', who: 'Oumarou Diabaté, former Niger coach', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/collective-ball-recovery-in-a-low-block.php', tags: ['low', 'unit'], summary: 'Goalkeeper, back four and midfield four rehearse low-block movements on a half pitch; the block shuffles to cover the presser.' },
    { id: 'back-four', title: 'Defending with a back four', who: 'FIFA elite session', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/defending-with-a-back-four.php', tags: ['low', 'mid', 'back-four', 'unit'], summary: 'Back-four duties against wide overloads and in the box, ending 4-2 v 5-2: force play around, not through.' },
    { id: 'schmidt-7v7', title: 'Pressing tournament (part 4)', who: 'Roger Schmidt', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/training-perspectives/on-the-training-ground-with/roger-schmidt/on-the-training-ground-with-roger-schmidt-part-4.php', tags: ['high', 'game'], summary: 'Competitive 7v7 pressing tournament built on ball orientation and aggressive forward pressure.' },
    { id: 'silva-1', title: 'Calmness under pressure (out-of-possession detail)', who: 'Gilberto Silva', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/training-perspectives/on-the-training-ground-with/gilberto-silva/on-the-training-ground-with-gilberto-silva-part-1.php', tags: ['mid', 'low', 'unit'], summary: 'Outnumbered defenders stay compact, screen passing options and shift together instead of pressing individually.' },
    { id: 'tc-9v9-high', title: '9v9+1: pressing high as a team', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/9v9-plus-1-team-game-pressing-high-as-a-team.php', tags: ['high', 'phase'], summary: 'Team game on a reduced pitch where the whole team presses high from the opponent’s build-up.' },
    { id: 'tc-6v6-high', title: '6v6: pressing in a high block', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/6v6-small-sided-game-pressing-in-a-high-block.php', tags: ['high', 'game'], summary: 'Small-sided game where the defending team must press in the opponent’s half with the centre-backs up at halfway.' },
    { id: 'tc-goal-kick', title: '8v8 attack v defence: pressing the goal kick (4-4-2)', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/8v8-attack-v-defence-pressing-the-goal-kick.php', tags: ['high', '4-4-2', 'phase'], summary: 'Pressing the opponent’s goal kick from a 4-4-2 on a reduced pitch, with transition into attack after the regain.' },
    { id: 'tc-compact-block', title: '6v6+2: initiating the press from a compact block', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/6v6-plus-2-team-game-initiating-the-press-from-a-compact-block.php', tags: ['mid', 'high', 'vs-4-3-3', 'unit'], summary: 'A 3-3 defensive shape presses a back four plus midfield three; decide when to jump once the first line is passed.' },
    { id: 'tc-8v7', title: '8v7: compact defending', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/8v7-team-game-compact-defending.php', tags: ['high', 'mid', 'phase'], summary: 'Stay compact when pressing, shift side to side, and drop together when the lines are broken.' },
    { id: 'tc-4v4-shape', title: '4v4+4: pressing and defensive shape', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/4v4-plus-4-small-sided-game-pressing-and-defensive-shape.php', tags: ['high', 'unit', 'warm-up'], summary: 'First two pressing lines work together; the second line springs forward if the first is broken.' },
    { id: 'tc-3v3-outnumbered', title: '3v3+2: pressing when outnumbered', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/talent-coach-programme/block-and-prevent/3v3-plus-2-possession-game-pressing-when-outnumbered.php', tags: ['high', 'mid', '4-3-3', 'warm-up'], summary: 'A three-player pressing line (front three or midfield trio) stops the ball being played through it in a 20 x 20 m area.' },
    { id: 'tc-2v2-coordination', title: '2v2+2: two players defending in coordination', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/block-and-prevent/2v2-plus-2-small-sided-game-two-players-pressing-in-coordination.php', tags: ['warm-up', '4-4-2', '3-5-2'], summary: 'Pairs decide together who presses and who covers: the base of a two-striker press.' },
    { id: 'tc-central', title: '4v4+2: protecting central areas', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/talent-coach-programme/block-and-prevent/4v4-plus-2-possession-game-protecting-central-areas.php', tags: ['mid', 'low', 'warm-up'], summary: 'Possession game that rewards the defending unit for stopping passes through it.' },
    { id: 'tc-central-cr', title: 'Preventing progression through central areas', who: 'FIFA Talent Coach Claudio García and Costa Rican FA Talent Coach Lina Arana', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/sessions/preventing-progression-through-central-areas.php', tags: ['mid', 'unit'], summary: 'Full session on blocking central progression; pressers stay aware of the striker behind them.' },
    { id: 'tc-1v1-marking', title: '10v10: 1v1 defensive marking', who: 'FIFA Talent Coach Programme', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/10v10-team-game-1v1-defensive-marking.php', tags: ['high', 'man-oriented', 'game'], summary: 'Man-oriented pressing from 3-3-3 systems: the front three decide who presses the goalkeeper and centre-backs.' },
    { id: 'bernhard-forward', title: 'Forward defending', who: 'Anouschka Bernhard, FIFA Technical Expert', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/bernhard-forward-defending.php', tags: ['high', 'counter'], summary: 'Reaction speed and aggressive forward defending, from 6v3 to a 9v9 counter-attacking game.' },
    { id: 'regain-high', title: 'Regaining possession high up the pitch', who: 'FIFA elite session', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/regaining-possession-high-up-the-pitch.php', tags: ['counter', 'high'], summary: '3v3+3 counter-pressing, a 4v4 and a 9v9: press, cover, balance and shadow-cover right after losing the ball.' },
    { id: 'pochert-counter', title: 'Preparing and executing counter-pressing', who: 'Anne Pochert, FIFA Technical Expert (Grasshopper Club Zürich)', org: 'FIFA Training Centre', url: 'https://fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/preparing-and-executing-counter-pressing.php', tags: ['counter'], summary: '3v1 rondo to 4v4+2 to 7v7: rest defence while attacking, then an immediate press after losing the ball.' },
    { id: 'boubou-counter', title: 'Instilling a counter-pressing mind', who: 'Noureddine Boubou', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/counter-pressing.php', tags: ['counter'], summary: 'Builds the habit of reacting the moment possession is lost, at high intensity and coordinated.' },
    { id: 'idrissi-recover', title: 'Recovering shape in defensive transitions', who: 'Abdallah Idrissi', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/defensive-transitions.php', tags: ['counter', 'mid', 'low'], summary: 'When the counter-press fails: get back into shape fast and close the space centrally.' },
    { id: 'dunker-recapture', title: 'Fast recapture', who: 'Jacqueline Dünker', org: 'FIFA Training Centre', url: 'https://www.fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/fast-recapture.php', tags: ['counter', 'high'], summary: 'Press in the opponent’s half immediately after losing the ball while the deeper players stay compact.' },
    { id: 'fa-boothroyd', title: 'Pressing, delaying, denying', who: 'Aidy Boothroyd, England U-21 head coach', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/coaching/out-of-possession-pressing-delaying-denying', tags: ['high', 'mid', 'low', 'unit'], summary: 'England’s three out-of-possession aspects in one session: pressing; delay, deny, dictate; emergency defending.' },
    { id: 'fa-roles', title: 'How to defend like England: roles and responsibilities', who: 'England senior team analysis', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/coaching/how-to-defend-like-england-roles-and-responsibilities', tags: ['high', 'video'], summary: 'Match clip breakdown of a rehearsed England press: who does what, and when.' },
    { id: 'fa-midblock', title: 'What is defending in a mid-block?', who: 'Paul Davis, FA national coach developer', org: 'The FA (England Football)', url: 'https://www.thefa.com/learning/coaching/what-is-defending-in-a-mid-block', tags: ['mid', 'video'], summary: 'Explains the mid-block and why teams use it, with a match example.' },
    { id: 'fa-transition', title: 'How to defend like England: transition', who: 'England senior team analysis', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/coaching/how-to-defend-like-england-transition', tags: ['counter', 'video'], summary: 'Video of how quickly the senior team reacts after losing the ball.' },
    { id: 'fa-overloads', title: 'How to defend like England: overloads', who: 'England senior team analysis', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/coaching/how-to-defend-like-england-overloads', tags: ['low', 'mid', 'video', 'back-three'], summary: 'How England deal with wide overloads and switches of play.' },
    { id: 'fa-build-pressing', title: 'How to build a session: pressing', who: 'England Football Learning', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/coaching/how-to-build-a-session-pressing', tags: ['warm-up', 'high', 'mid'], summary: 'Uses the STEP framework (space, task, equipment, people) to make pressing practices easier or harder.' },
    { id: 'fa-dna-oop', title: 'England DNA: out of possession', who: 'England Football', org: 'The FA (England Football)', url: 'https://www.thefa.com/bootroom/resources/england-dna/how-we-play/out-of-possession', tags: ['high', 'mid', 'low'], summary: 'The national philosophy: the nearest player triggers the press, teammates support, the shape stays compact behind.' }
  ];

  function relevantSources(formation, block, opp, limit) {
    const want = [block, formation, 'vs-' + opp];
    if (/^3/.test(formation)) want.push('back-three');
    else want.push('back-four');
    const score = s => s.tags.reduce((a, t) => a + (t === block ? 3 : want.includes(t) ? 2 : 0), 0);
    return SOURCES.map(s => ({ s, k: score(s) })).filter(x => x.k > 0).sort((a, b) => b.k - a.k || a.s.title.localeCompare(b.s.title)).slice(0, limit || 8).map(x => x.s);
  }

  return { L, W, FORMATIONS, OPPONENTS, BLOCKS, SOURCES, shape, pressRoles, applyPress, opponentShape, compactness, scenario, pressingPlan, buildSession, relevantSources, lineOf };
});
