/** 单镜生成的失败重试策略（纯逻辑，不碰 React / fetch，方便单测与复用）。
 *
 *  规则：首跑 + `retries` 次重试，每次重试前退避（给 ComfyUI 清队列、释放显存留时间）；
 *  `recover` 用来「先接回服务端还在跑的那次任务」，命中就当成功，省一次 GPU；
 *  次数用尽返回 ok=false，由调用方标记「跳过这一镜、继续下一镜」；
 *  `shouldStop` 命中（用户点停止）立刻返回 stopped=true，不给镜头判死刑。 */

/** 重试前的退避（毫秒）：2 秒 → 5 秒 → 10 秒，够 ComfyUI 缓一口气又不至于让用户等太久 */
export const RETRY_BACKOFF = [2000, 5000, 10000];

export type RunShotOptions = {
  /** 额外重试次数（0＝不重试，失败即放弃） */
  retries: number;
  /** 一次尝试：成功正常返回，失败 throw */
  attempt: (attempt: number) => Promise<void>;
  /** 重试前先试着接回已经在跑的任务；返回 true 表示接回并已出片 */
  recover?: (attempt: number) => Promise<boolean>;
  /** 即将重试（标记 UI、记下失败原因）；在退避等待之前调用 */
  onWillRetry?: (attempt: number, message: string) => void;
  /** 用户点了停止 */
  shouldStop?: () => boolean;
  /** 可替换的 sleep / 退避表 / 检查粒度，测试用 */
  sleep?: (ms: number) => Promise<void>;
  backoff?: number[];
  tick?: number;
};

export type RunShotResult =
  | { ok: true; attempts: number; message: '' }
  | { ok: false; stopped: boolean; attempts: number; message: string };

export async function runShotWithRetry(o: RunShotOptions): Promise<RunShotResult> {
  const total = 1 + Math.max(0, Math.min(8, Math.round(Number(o.retries) || 0)));
  const backoff = o.backoff && o.backoff.length ? o.backoff : RETRY_BACKOFF;
  const tick = Math.max(50, Math.round(Number(o.tick) || 400));
  const sleep = o.sleep || ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const stopped = () => !!o.shouldStop?.();

  let last = '';
  for (let attempt = 0; attempt < total; attempt++) {
    if (stopped()) return { ok: false, stopped: true, attempts: attempt, message: last };

    if (attempt > 0) {
      o.onWillRetry?.(attempt, last);
      // 退避期间按 tick 轮询停止信号，「停止」不用等退避结束才生效
      const wait = backoff[Math.min(attempt - 1, backoff.length - 1)];
      for (let w = 0; w < wait; w += tick) {
        if (stopped()) return { ok: false, stopped: true, attempts: attempt, message: last };
        await sleep(Math.min(tick, wait - w));
      }
      if (stopped()) return { ok: false, stopped: true, attempts: attempt, message: last };
    }

    try {
      await o.attempt(attempt);
      return { ok: true, attempts: attempt + 1, message: '' };
    } catch (e: any) {
      last = String(e?.message || '生成失败');
      if (stopped()) return { ok: false, stopped: true, attempts: attempt + 1, message: last };
      // 失败可能只是本地轮询断了、服务端任务还在跑：先试接回
      if (attempt + 1 < total && o.recover) {
        try {
          if (await o.recover(attempt)) return { ok: true, attempts: attempt + 1, message: '' };
        } catch (e2: any) {
          last = String(e2?.message || last);
          if (stopped()) return { ok: false, stopped: true, attempts: attempt + 1, message: last };
        }
      }
    }
  }
  return { ok: false, stopped: false, attempts: total, message: last };
}
