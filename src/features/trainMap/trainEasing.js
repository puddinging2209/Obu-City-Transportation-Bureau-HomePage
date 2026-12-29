// 駅間の加減速(trainMapWorker.js と列車情報の列車位置表示で共有する)
export const ACCEL_SEC = 30; // 発車時の加速・到着時の減速にかける時間(秒)の上限

/**
 * 停車駅〜停車駅の所要時間 T の間に、時刻 t までに進んだ距離の割合(0〜1)。
 * 加速(ACCEL_SEC) → 巡航 → 減速(ACCEL_SEC) の台形速度カーブ
 */
export function easedFraction(t, T) {
	const clamped = Math.min(Math.max(t, 0), T);
	const ta = Math.min(ACCEL_SEC, T * 0.4);
	const total = T - ta; // 最高速度 1 としたときの総移動量
	let pos;
	if (clamped < ta) {
		pos = (clamped * clamped) / (2 * ta);
	} else if (clamped <= T - ta) {
		pos = ta / 2 + (clamped - ta);
	} else {
		const u = T - clamped;
		pos = total - (u * u) / (2 * ta);
	}
	return pos / total;
}
