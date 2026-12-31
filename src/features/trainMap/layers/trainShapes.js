import typesData from '../../../data/types.json';

// ===================================================================
// 列車の3D形状（実寸[m]）。長さ・編成数は trainMapWorker.js の CAR_LENGTH_M と、列車ごとの両数(utils/Train.js の getCars)
// ===================================================================
export const CAR_WIDTH_M = 14;
export const CAR_HEIGHT_M = 16;

// 先頭車両の前方上部を斜めに削る。SolidPolygonLayer は斜面を作れないので階段状で近似する
const BEVEL_LENGTH_M = 10; // 削る長さ(前後方向)
const BEVEL_DROP_M = 6; // 先端で低くなる高さ
const BEVEL_STEPS = 8;

// 左側通行・退避による横ずれは trainMapWorker.js が各両の座標に反映済み(SIDING_SPACING_M は CAR_WIDTH_M + 2)

// z-fighting 対策: 重なったときに上位の種別が上に見えるよう、種別が1つ下がるごとに高さをわずかに低くする
const RANK_HEIGHT_STEP_M = 0.01;

const typeKeys = Object.keys(typesData);
/** 種別の順位。types.json で後ろにあるほど大きい(上位) */
export function getTypeRank(type) {
	const index = typeKeys.indexOf(type);
	return index >= 0 ? index : typeKeys.findIndex((key) => typesData[key]?.name === type);
}

const FALLBACK_COLOR = [136, 136, 136];
const M_PER_DEG_LAT = 110574;
const M_PER_DEG_LNG = 111320;

// ===================================================================
// 色
// ===================================================================
function hexToRgb(hex) {
	if (typeof hex !== 'string') return null;
	let h = hex.trim().replace(/^#/, '');
	if (h.length === 3) h = [...h].map((c) => c + c).join('');
	if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
	return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** types.json の色定義を読む。文字列 / {light, dark} / 配列 のいずれにも対応 */
function resolveTypeColor(type, mode) {
	const entry = typesData[type] ?? Object.values(typesData).find((t) => t.name === type);
	if (!entry) return FALLBACK_COLOR;
	const raw = entry.color ?? entry.colors ?? entry[mode + 'Color'] ?? entry.fill;
	let candidate = raw;
	if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
		candidate = raw[mode] ?? raw.light ?? raw.dark ?? Object.values(raw)[0];
	}
	if (Array.isArray(candidate) && candidate.length >= 3) return candidate.slice(0, 3);
	return hexToRgb(candidate) ?? hexToRgb(entry[mode + 'Color']) ?? FALLBACK_COLOR;
}

/** 種別ごとの色を一度だけ解決して返す関数を作る */
export function createColorResolver(mode) {
	const cache = new Map();
	return (type) => {
		if (!cache.has(type)) cache.set(type, resolveTypeColor(type, mode));
		return cache.get(type);
	};
}

// ===================================================================
// 形状
// ===================================================================
/** 前端→後端の2点から、1両ぶんの座標系(中心・向き・メートル換算)を作る */
function carFrame(fLng, fLat, rLng, rLat) {
	const midLng = (fLng + rLng) / 2;
	const midLat = (fLat + rLat) / 2;
	const cosLat = Math.cos((midLat * Math.PI) / 180);
	const dx = (fLng - rLng) * M_PER_DEG_LNG * cosLat;
	const dy = (fLat - rLat) * M_PER_DEG_LAT;
	const len = Math.hypot(dx, dy);
	if (!(len > 0)) return null; // 0 または NaN
	const fx = dx / len; // 進行方向
	const fy = dy / len;
	return {
		midLng,
		midLat,
		len,
		fx,
		fy,
		sx: -fy, // 進行方向の左
		sy: fx,
		mToLng: 1 / (M_PER_DEG_LNG * cosLat),
		mToLat: 1 / M_PER_DEG_LAT,
	};
}

/** 進行方向 a0〜a1[m]（中心基準）、幅 halfW[m] の長方形 */
function rectangle(f, a0, a1, halfW) {
	const polygon = [
		[a0, -halfW],
		[a1, -halfW],
		[a1, halfW],
		[a0, halfW],
	].map(([a, b]) => {
		return [f.midLng + (f.fx * a + f.sx * b) * f.mToLng, f.midLat + (f.fy * a + f.sy * b) * f.mToLat];
	});
	return polygon.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) ? polygon : null;
}

/**
 * 1列車ぶんの描画用ポリゴン(extruded)を作る。
 * train.cars は [frontLng, frontLat, rearLng, rearLat] を両ごとに並べた配列で、先頭車両が 0 番目。
 * 横ずれ(左側通行・退避)は cars の座標に含まれている
 */
export function buildTrainPolygons(train, color) {
	const items = [];
	const halfW = CAR_WIDTH_M / 2;
	// 最上位の種別を基準に、下位ほど少しだけ低くする
	const baseHeight = CAR_HEIGHT_M - Math.max(typeKeys.length - 1 - getTypeRank(train.type), 0) * RANK_HEIGHT_STEP_M;
	const { cars } = train;

	const add = (polygon, height) => {
		if (polygon) items.push({ polygon, height, color, id: train.number, position: train.position });
	};

	for (let i = 0; i * 4 < cars.length; i++) {
		const f = carFrame(cars[i * 4], cars[i * 4 + 1], cars[i * 4 + 2], cars[i * 4 + 3]);
		if (!f) continue;
		const halfL = f.len / 2;

		if (i !== 0) {
			add(rectangle(f, -halfL, halfL, halfW), baseHeight);
			continue;
		}
		// 先頭車両: 前方を階段状に低くして斜めに削ったように見せる。
		// 重なる段どうしの側面は同じ色・同じ向きなので、同一平面でもちらつかない
		for (let k = 0; k <= BEVEL_STEPS; k++) {
			const cut = BEVEL_LENGTH_M * (1 - k / BEVEL_STEPS);
			add(rectangle(f, -halfL, halfL - cut, halfW), baseHeight - (BEVEL_DROP_M * k) / BEVEL_STEPS);
		}
	}
	return items;
}

/**
 * 従来の三角形アイコン用の角度。IconLayer の getAngle は「上(北)向きのアイコンを反時計回りに回す度数」。
 * 編成全体の進行方向(先頭車両の前端→最後尾の後端)から求める
 */
export function calcTrainAngle({ cars }) {
	if (!cars || cars.length < 4) return 0;
	const last = cars.length - 4;
	const cosLat = Math.cos((cars[1] * Math.PI) / 180);
	const dx = (cars[0] - cars[last + 2]) * M_PER_DEG_LNG * cosLat;
	const dy = (cars[1] - cars[last + 3]) * M_PER_DEG_LAT;
	if (!(Math.hypot(dx, dy) > 0)) return 0;
	return -(Math.atan2(dx, dy) * 180) / Math.PI;
}
