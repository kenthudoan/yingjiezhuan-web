import { describe, expect, it } from 'vitest';
import { SCRIPT } from '../src/data/game';
import { startStory, nextStep, restoreStoryPosition, type Story } from '../src/story';
import { storyText } from '../src/i18n/story-localization';

// These tests execute the real interpreter from original choice anchors.
// They certify branch semantics, not full gameplay completion.
const fixture = (pc: number): Story => {
  const state = startStory(SCRIPT, { party: ['liu_bei', 'guan_yu', 'zhang_fei'] });
  state.pc = pc;
  return state;
};
const choose = (state: Story, answer: number, stop: () => boolean) => {
  const api = { join(s: Story, id: string) { if (!s.party.includes(id)) s.party.push(id); } };
  for (let i = 0, step = nextStep(SCRIPT, state, answer, api); i < 200 && step; i++, step = nextStep(SCRIPT, state, 0, api)) {
    if (stop()) return;
  }
  if (!stop()) throw new Error('Original branch did not reach expected state at '+state.pc);
};
describe('Quan Do original route semantics', () => {
  it.each([[2663,0],[2737,0],[2737,2]] as const)('preserves fatal admission at %i option %i', (pc, answer) => {
    const state = fixture(pc);
    choose(state, answer, () => state.flags.orig_game_over === 1);
    expect(state.flags.orig_game_over).toBe(1);
  });
  it.each([[2663,1,2685],[2737,1,2779]] as const)('preserves surviving choice at %i option %i', (pc, answer, roomPc) => {
    const state = fixture(pc);
    choose(state, answer, () => state.pc === roomPc);
    expect(state.flags.orig_game_over).not.toBe(1);
    const saved = JSON.parse(JSON.stringify(state)) as Story;
    expect(restoreStoryPosition(SCRIPT, saved)).toBe(true);
    expect(saved.pc).toBe(state.pc);
    expect(saved.flags).toEqual(state.flags);
  });
  it('keeps the Tương Dương route and 2000 gold reward', () => {
    const state = fixture(3018), gold = state.gold;
    state.flags.orig_route_c2_s0_b12 = 0;
    choose(state, 0, () => state.section === 'c2_s0_story17');
    expect(state.flags.orig_route_c2_s0_b12).toBe(1);
    expect(state.gold).toBe(gold + 2000);
  });
  it('keeps the Nhữ Nam route and camp binding', () => {
    const state = fixture(3018), gold = state.gold;
    state.flags.orig_route_c2_s0_b12 = 0;
    choose(state, 1, () => state.resume?.t === 'camp' && state.resume.id === 'c2_s0_b16');
    expect(state.gold).toBe(gold);
    expect(state.flags.orig_route_c2_s0_b12).toBe(0);
  });
  it.each([0,1])('preserves optional Lưu Tích recruitment on option %i', answer => {
    const state = fixture(3128);
    choose(state, answer, () => state.section === 'c2_s0_story17');
    expect(state.party.includes('liu_pi')).toBe(answer === 0);
    const option = SCRIPT.steps[3128];
    if (option.t !== 'choice') throw new Error('Original choice changed');
    const text = option.options[answer].label;
    expect(storyText('vi-VN','campaign:yingjiezhuan:choice:3128',answer,text)).not.toMatch(/\p{Script=Han}/u);
    expect(storyText('zh-TW','campaign:yingjiezhuan:choice:3128',answer,text)).toBe(text);
  });
});
