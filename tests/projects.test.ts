import { describe, expect, it } from 'vitest';
import {
  appendProgressLogToNodes,
  clampProgress,
  computeStaleDays,
  createBadgeRecord,
  createLifeProjectOutlineNodes,
  createProjectRecord,
  mergeProjectsManifest,
  parseProjectsManifest,
  serializeProjectsManifest,
} from '../src/core/projects';

describe('life projects core logic', () => {
  it('builds a clean 4-section outline skeleton and appends dated progress entries', () => {
    const skeleton = createLifeProjectOutlineNodes('每周稳定输出 1 篇深度文章', '2026-12-31');
    expect(skeleton.map((n) => n.text)).toEqual([
      '目标与里程碑',
      '行动原则与清单',
      '进度与心得日志',
      '当前卡点与待办',
    ]);
    expect(skeleton[0].children[0].text).toBe('每周稳定输出 1 篇深度文章');
    expect(skeleton[2].children[0].text).toBe('2026-12-31：项目启动');

    const updated = appendProgressLogToNodes(skeleton, '完成了第一篇提纲拆解', '2026-12-31');
    expect(updated[2].children[0].text).toBe('2026-12-31：完成了第一篇提纲拆解');
    expect(updated[2].children).toHaveLength(2);
  });

  it('computes stale days accurately and clamps progress between 0 and 100', () => {
    expect(clampProgress(-10)).toBe(0);
    expect(clampProgress(128.6)).toBe(100);
    expect(clampProgress(42.4)).toBe(42);

    const project = createProjectRecord({
      title: '体能重塑',
      docId: 'doc_1',
      now: '2026-12-20T00:00:00.000Z',
    });
    const nowMs = new Date('2026-12-31T00:00:00.000Z').getTime();
    expect(computeStaleDays(project, nowMs)).toBe(11);
  });

  it('round-trips projects & badges manifest and merges concurrent edits without losing badges', () => {
    const p1Old = createProjectRecord({
      title: '公众号写作',
      docId: 'doc_w',
      goal: '周更一篇',
      now: '2026-12-30T08:00:00.000Z',
    });
    const p1New = {
      ...p1Old,
      progress: 45,
      currentBlocker: '开头切入太慢',
      updatedAt: '2026-12-31T09:00:00.000Z',
    };
    const bRemote = createBadgeRecord({
      title: '破冰起航',
      reason: 'AI 教练颁发：完成首周稳定推进',
      projectId: p1Old.id,
      icon: 'trophy',
      now: '2026-12-30T10:00:00.000Z',
    });
    const bLocal = createBadgeRecord({
      title: '攻克卡点',
      reason: '拆小动作顺利完成草稿',
      projectId: p1Old.id,
      icon: 'flame',
      now: '2026-12-31T10:00:00.000Z',
    });

    const serialized = serializeProjectsManifest({ projects: [p1New], badges: [bLocal] });
    const parsed = parseProjectsManifest(serialized);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.projects[0].progress).toBe(45);
    expect(parsed.projects[0].currentBlocker).toBe('开头切入太慢');
    expect(parsed.badges[0].icon).toBe('flame');

    // Concurrent merge keeps newer project state AND preserves both remote & local badges
    const merged = mergeProjectsManifest(
      { projects: [p1Old], badges: [bRemote] },
      { projects: [p1New], badges: [bLocal] },
    );
    expect(merged.projects).toHaveLength(1);
    expect(merged.projects[0].progress).toBe(45);
    expect(merged.badges.map((b) => b.title)).toEqual(['攻克卡点', '破冰起航']);
  });
});
