import linesData from '../../data/lines.json';
import lineShapeData from '../../data/lineShape.json';
import routesData from '../../data/routes.json';
import stationsData from '../../data/stations.json';
import typesData from '../../data/types.json';
import { getCars } from '../../utils/Train.js';
import { easedFraction } from './trainEasing';

const typeExceptions = {
	'普通 ': '普通',
	たこつぼ: '特急',
};

const typePriorities = Object.fromEntries(Object.keys(typesData).map((d, i) => [d, i]));

const stations = Object.values(stationsData);
const lineCodeNameMap = Object.fromEntries(
	Object.values(linesData)
		.reverse()
		.map((l) => [l.json, l.id]),
);

let trains = null;

function normalizeSec(sec) {
	if (sec === null) {
		return null;
	}
	const rest = sec % (24 * 60 * 60);
	if (3 * 60 * 60 <= rest) {
		return rest;
	}
	return rest + 24 * 60 * 60;
}

/**
 * 路線内の始発時刻と終着時刻を返す
 * @param {object} train 列車オブジェクト
 * @returns {[number, number]} [始発時刻, 終着時刻, 平均時刻]
 */
function getTrainTimeRange(train) {
	const timetable = train.timetable;
	const startAt = normalizeSec(timetable._data[timetable.firstStationIndex].departure);
	const endAt = normalizeSec(timetable._data[timetable.terminalStationIndex].arrival ?? timetable._data[timetable.terminalStationIndex].departure);
	return [startAt, endAt, (startAt + endAt) / 2];
}

const stationIdCache = new Map();
function getStationId(numbering) {
	if (stationIdCache.has(numbering)) return stationIdCache.get(numbering);
	const numberingNormalized = numbering.substring(0, 4);
	const id = stations.find((s) => s.code.includes(numberingNormalized) || s.name === numberingNormalized)?.id;
	stationIdCache.set(numbering, id);
	return id;
}

function searchStops(train, lineCode, prevArr, index) {
	return train.timetable._data
		.map((sta, i) => {
			const stationId = sta?.stationId;
			if (!sta || !stationId) return null;
			if (lineCode == 'KT' && stationId === 'chr') return null;
			if (lineCode == 'MR' && (stationId === 'okw' || stationId === 'hno')) return null;
			if (lineCode == 'NK' && (stationId === 'kyw' || stationId === 'tmo')) return null;
			if (lineCode == 'TT' && (stationId === 'tgw' || stationId === 'hsd' || (stationId === 'ktk' && sta.stopType === 2))) return null;
			if (lineCode == 'MY' && stationId === 'kry') return null;
			if (![1, 2].includes(sta.stopType)) return null;
			// 運転停車: 通過扱いだが、到着時刻と出発時刻の両方があり、停車時間がある。通常の停車と同じように止まる
			const operationalStop = sta.stopType === 2 && sta.arrival != null && sta.departure != null && sta.departure > sta.arrival;
			const nextTrainNum = i === train.timetable._data.length - 1 && train.note?.includes('次') ? train.note.replace('次', '') : null;
			return {
				id: stationId,
				stopType: sta.stopType === 1 || operationalStop ? 'stop' : 'pass',
				operationalStop, // 列車情報では通過駅と同じ見た目(小さな灰色の時刻つき)で出す
				arr: sta.arrival ?? (!(index === 0 && i === train.timetable.firstStationIndex) ? sta.departure : prevArr) ?? null,
				dep: sta.departure ?? null,
				lineName: sta.lineName,
				nextTrainNum,
			};
		})
		.filter((sta) => sta !== null);
}

function sortTrains(trains) {
	const sorted = trains.sort((a, b) => getTrainTimeRange(a.train)[2] - getTrainTimeRange(b.train)[2]);
	return sorted;
}

function formatStops(trains) {
	const sorted = sortTrains(trains);
	const timetables = sorted.flatMap((t, i) => searchStops(t.train, t.lineCode, t.prevArr, i));
	const result = [];
	for (let i = 0; i < timetables.length; i++) {
		if (i < timetables.length - 2 && timetables[i].id === timetables[i + 1].id) {
			result.push({
				id: timetables[i].id,
				stopType: timetables[i].stopType,
				arr: timetables[i].arr,
				dep: timetables[i + 1].dep,
				lineName: timetables[i].lineName,
				operationalStop: timetables[i].operationalStop || timetables[i + 1].operationalStop,
			});
		} else if (i > 0 && timetables[i - 1].id === timetables[i].id) {
			continue;
		} else if (timetables[i].id === 'obu' && timetables[i].stopType === 'pass') {
			continue;
		} else if (
			timetables[i].lineName === 'kt' &&
			((timetables.some((sta) => sta.id === 'obu' && sta.stopType === 'stop') &&
				['obm', 'krn', 'wks'].includes(timetables[i].id) &&
				timetables[i].stopType === 'pass') ||
				timetables[i].id === 'chr')
		) {
			continue;
		} else result.push(timetables[i]);
	}

	return result;
}

function setTrains(ouds) {
	const trainsGroupByNumber = {};
	const sequenceNumbers = {};
	for (const oud of ouds) {
		const lineCode = oud.railway.name;
		for (const train of oud.railway.diagrams[0].trains.flat()) {
			train.timetable._data.forEach((d, i) => {
				if (d) {
					d.stationId = getStationId(oud.railway.stations.at(i * (train.direction ? -1 : 1) - train.direction).name);
					d.lineName = lineCodeNameMap[oud.railway.name];
					d.arrival = normalizeSec(d.arrival);
					d.departure = normalizeSec(d.departure);
				}
			});
			sequenceNumbers[lineCode] ??= 0;
			const number = train.number || String(lineCode + sequenceNumbers[lineCode]++);
			const prevTrain = oud.railway.diagrams[0].trains.flat().find((t) => t.note === '次' + number);
			const prevArr = prevTrain?.timetable._data[prevTrain.timetable.terminalStationIndex].arrival ?? null;
			trainsGroupByNumber[number] ??= [];
			trainsGroupByNumber[number].push({
				train,
				lineCode,
				type: oud.railway.trainTypes[train.type].name,
				prevArr,
			});
		}
	}
	const trainsGroupByType = [];
	for (const [number, train] of Object.entries(trainsGroupByNumber)) {
		const stops = formatStops(train);
		if (!stops.length) {
			continue;
		}
		const type = typeExceptions[train[0].type] ?? train[0].type;
		const nextTrainNum = stops.at(-1).nextTrainNum;
		trainsGroupByType[typePriorities[type]] ??= [];
		trainsGroupByType[typePriorities[type]].push({
			stops: stops.map(({ nextTrainNum, ...rest }) => rest),
			type,
			number,
			startAt: stops[0].arr ?? stops[0].dep,
			endAt: stops.at(-1).arr,
			nextTrainNum,
		});
	}
	trains = new Set(trainsGroupByType.flat());
}

// ===================================================================
// 路線形状（[lat, lon, rate] の配列）を距離(m)ベースで扱うための関数群
// ===================================================================
const lineGeoCache = {};

/** 路線ごとの形状と累積距離(m)。未知の路線なら null */
function getLineGeo(lineName) {
	if (lineGeoCache[lineName]) return lineGeoCache[lineName];
	const shape = lineShapeData[lineName];
	if (!shape || shape.length < 2) return null;
	const cum = [0];
	for (let i = 1; i < shape.length; i++) {
		const meanLat = ((shape[i][0] + shape[i - 1][0]) / 2) * (Math.PI / 180);
		const dy = (shape[i][0] - shape[i - 1][0]) * 110574;
		const dx = (shape[i][1] - shape[i - 1][1]) * 111320 * Math.cos(meanLat);
		cum.push(cum[i - 1] + Math.hypot(dx, dy));
	}
	return (lineGeoCache[lineName] = { shape, cum });
}

/** 昇順配列 arr で value 以下となる最初の添字(1以上)を二分探索。範囲外は端のセグメントに丸める */
function findSegment(arr, value, keyOf) {
	let lo = 1;
	let hi = arr.length - 1;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (value <= keyOf(arr[mid])) hi = mid;
		else lo = mid + 1;
	}
	return lo;
}

const identity = (v) => v;
const rateOf = (point) => point[2];

function rateToMeters({ shape, cum }, rate) {
	const i = findSegment(shape, rate, rateOf);
	const span = shape[i][2] - shape[i - 1][2];
	const t = span === 0 ? 0 : (rate - shape[i - 1][2]) / span;
	return cum[i - 1] + (cum[i] - cum[i - 1]) * t;
}

/** 線路上 m メートルの座標 [lng, lat]。両端の外側は端のセグメントを延長する */
function metersToPoint({ shape, cum }, m) {
	const i = findSegment(cum, m, identity);
	const span = cum[i] - cum[i - 1];
	const t = span === 0 ? 0 : (m - cum[i - 1]) / span;
	return [shape[i - 1][1] + (shape[i][1] - shape[i - 1][1]) * t, shape[i - 1][0] + (shape[i][0] - shape[i - 1][0]) * t];
}

// ===================================================================
// 運行ルート（区間をつないだ経路）上の距離で位置を扱う
// 分岐をまたぐときも、各両が元の路線を辿るようにするため、現在の路線ではなくルート全体で配置する
// ===================================================================
const routePathCache = new Map();

/** ルート全体を、進行順に並んだ「路線の一部」の列として扱う。作れなければ null */
function getRoutePath(routeReference, routes) {
	if (routePathCache.has(routeReference)) return routePathCache.get(routeReference);

	const pieces = [];
	const byPiece = new Map(); // routes の要素 → pieces の要素
	let start = 0;
	let valid = true;
	for (const segment of routes) {
		for (const piece of segment) {
			const geo = getLineGeo(piece.line);
			if (!geo) {
				valid = false;
				continue;
			}
			const mFrom = rateToMeters(geo, piece.from);
			const mTo = rateToMeters(geo, piece.to);
			const entry = { line: piece.line, geo, mFrom, dir: mTo >= mFrom ? 1 : -1, len: Math.abs(mTo - mFrom), start, index: pieces.length };
			pieces.push(entry);
			byPiece.set(piece, entry);
			start += entry.len;
		}
	}
	const path = valid && pieces.length > 0 ? { pieces, byPiece, total: start, reverse: findReversals(pieces) } : null;
	routePathCache.set(routeReference, path);
	return path;
}

/** 路線の一部 piece 上の距離 m(piece 内の位置)の座標 [lng, lat]。範囲外は piece を延長する */
function piecePoint(piece, m) {
	return metersToPoint(piece.geo, piece.mFrom + piece.dir * m);
}

/**
 * 継ぎ目ごとに「進行方向が逆転する(折り返し)か」を返す。reverse[i] は pieces[i-1] と pieces[i] の継ぎ目。
 * 継ぎ目の手前で来た向きと、継ぎ目の先へ出ていく向きの内積が負なら折り返し
 */
function findReversals(pieces) {
	return pieces.map((piece, i) => {
		const prev = pieces[i - 1];
		if (!prev || prev.len < 1 || piece.len < 1) return false;
		const probe = Math.min(5, prev.len / 2, piece.len / 2);
		const joint = piecePoint(prev, prev.len);
		const before = piecePoint(prev, prev.len - probe);
		const after = piecePoint(piece, probe);
		const cosLat = Math.cos((joint[1] * Math.PI) / 180);
		const inX = (joint[0] - before[0]) * cosLat;
		const inY = joint[1] - before[1];
		const outX = (after[0] - joint[0]) * cosLat;
		const outY = after[1] - joint[1];
		return inX * outX + inY * outY < 0;
	});
}

/**
 * ルート上 d メートルの座標 [lng, lat]。hint は基準にする pieces の添字(列車の中心がいる路線の一部)。
 * 始点より前・終点より後は端の路線を延長する。
 * 折り返しの継ぎ目は越えない: 先の路線へ進むと来た線路に重なってしまうので、手前の路線を延長して置く
 */
function routePoint({ pieces, reverse }, d, hint) {
	let i = hint;
	while (i < pieces.length - 1 && d > pieces[i].start + pieces[i].len && !reverse[i + 1]) i++;
	while (i > 0 && d < pieces[i].start && !reverse[i]) i--;
	return piecePoint(pieces[i], d - pieces[i].start);
}

// ===================================================================
// 編成（各両をルートに沿って配置）
// ===================================================================
const DEFAULT_CAR_COUNT = 4; // 両数が分からない列車の編成(編成の中央が列車の座標)
const CAR_LENGTH_M = 30; // 1両の長さ
const CAR_GAP_M = 1; // 両間の隙間

const carCountCache = new Map();
/** 列車番号に対応する両数(utils/Train.js の getCars)。取得できなければ 4 両 */
function getCarCount(number) {
	if (!carCountCache.has(number)) {
		const count = Math.floor(Number(getCars(number)));
		carCountCache.set(number, count > 0 ? count : DEFAULT_CAR_COUNT);
	}
	return carCountCache.get(number);
}

/** 編成全体の長さ(m) */
function trainLengthM(carCount) {
	return carCount * CAR_LENGTH_M + (carCount - 1) * CAR_GAP_M;
}

// 左側通行: 線路の中心から進行方向に対して左へずらす距離(m)
const LANE_OFFSET_M = 8;
// 退避1段ぶんの左へのずれ(m)。車体幅(layers/trainShapes.js の CAR_WIDTH_M = 14) + 2m
const SIDING_SPACING_M = 16;

// 横にずらした経路を作るための標本の取り方(m)
const OFFSET_PATH_STEP_M = 5;
const OFFSET_PATH_MIN_HALF_SPAN_M = 150;

/**
 * ルート上の centerD の前後で、進行方向の左へ leftOffset だけずらした曲線(折れ線)を作る。
 * 各点は { lng, lat, s }。s はこの曲線に沿った距離で、centerD に対応する点が s = 0
 */
function buildOffsetPath(path, centerD, hint, leftOffset, carCount) {
	// 長い編成でも前後端が範囲に収まるように、半幅は編成の半分の長さ + 余裕(標本間隔の倍数)
	const halfSpan = Math.ceil(Math.max(OFFSET_PATH_MIN_HALF_SPAN_M, trainLengthM(carCount) / 2 + 30) / OFFSET_PATH_STEP_M) * OFFSET_PATH_STEP_M;
	const count = Math.floor((halfSpan * 2) / OFFSET_PATH_STEP_M) + 1;
	const points = [];
	for (let i = 0; i < count; i++) {
		points.push(routePoint(path, centerD - halfSpan + i * OFFSET_PATH_STEP_M, hint));
	}

	const cosLat = Math.cos((points[(count - 1) >> 1][1] * Math.PI) / 180);
	const mToLng = 1 / (111320 * cosLat);
	const mToLat = 1 / 110574;
	const shifted = points.map((point, i) => {
		// 前後の標本から進行方向を求め、その左へずらす
		const prev = points[Math.max(i - 1, 0)];
		const next = points[Math.min(i + 1, count - 1)];
		const dx = (next[0] - prev[0]) * 111320 * cosLat;
		const dy = (next[1] - prev[1]) * 110574;
		const len = Math.hypot(dx, dy) || 1;
		return { lng: point[0] + (-dy / len) * leftOffset * mToLng, lat: point[1] + (dx / len) * leftOffset * mToLat };
	});

	// 曲線に沿った距離。centerD の点(中央の標本)を 0 にそろえる
	const mid = (count - 1) >> 1;
	const along = [0];
	for (let i = 1; i < count; i++) {
		along.push(along[i - 1] + Math.hypot((shifted[i].lng - shifted[i - 1].lng) * 111320 * cosLat, (shifted[i].lat - shifted[i - 1].lat) * 110574));
	}
	return shifted.map((p, i) => ({ ...p, s: along[i] - along[mid] }));
}

/** 曲線上の距離 s の座標 [lng, lat]。両端の外側は端の線分を延長する */
function offsetPathPoint(points, s) {
	let lo = 0;
	let hi = points.length - 2;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (points[mid].s <= s) lo = mid;
		else hi = mid - 1;
	}
	const a = points[lo];
	const b = points[lo + 1];
	const span = b.s - a.s;
	const t = span === 0 ? 0 : (s - a.s) / span;
	return [a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t];
}

/**
 * 各両の前端・後端の座標を平坦な配列 [frontLng, frontLat, rearLng, rearLat, ...] で返す。
 * 先頭(進行方向の先頭車両)が 0 番目。各両の向きは前端→後端の線路形状で決まる。
 * 横にずらした曲線に沿って並べるので、カーブでも両どうしの間隔が変わらない
 */
function calcCars(path, centerD, hint, leftOffset, carCount) {
	const curve = buildOffsetPath(path, centerD, hint, leftOffset, carCount);
	const pitch = CAR_LENGTH_M + CAR_GAP_M;
	const cars = [];
	for (let i = 0; i < carCount; i++) {
		const s = ((carCount - 1) / 2 - i) * pitch; // i=0 が進行方向の最前
		cars.push(...offsetPathPoint(curve, s + CAR_LENGTH_M / 2), ...offsetPathPoint(curve, s - CAR_LENGTH_M / 2));
	}
	return cars;
}

// ===================================================================
// 駅間の加減速
// ===================================================================
// 途中駅でこの時間以上停車する列車は、通過列車を待っている(通過待ち)とみなして退避させる
const PASS_WAIT_DWELL_SEC = 120;

// ===================================================================
// 列車ごとの現在状態
// ===================================================================
const timedStopsCache = new WeakMap();
/** 時刻のある駅だけ(routes の添字と対応する) */
function getTimedStops(train) {
	let timed = timedStopsCache.get(train);
	if (!timed) {
		timed = train.stops.filter((stop) => !(stop.dep == null && stop.arr == null));
		timedStopsCache.set(train, timed);
	}
	return timed;
}

/**
 * 停車中か移動中かを判定する
 * - dwell: index 番目の駅に停車(または始発前/終着後で動かない)。stopId は営業上の停車駅のみ
 * - move: index 番目の駅から index+1 番目の駅へ移動中
 */
function resolveState(timed, sec) {
	for (let i = 0; i < timed.length; i++) {
		const stop = timed[i];
		if (stop.arr <= sec && sec < stop.dep) {
			return { kind: 'dwell', index: i, stopId: stop.id, stopType: stop.stopType, dwellSec: stop.dep - stop.arr, departure: stop.dep };
		}
		if (sec < stop.arr) {
			return i === 0 ? { kind: 'dwell', index: 0, stopId: null } : { kind: 'move', index: i - 1 };
		}
	}
	return { kind: 'dwell', index: timed.length, stopId: null };
}

/** 停車中の位置 */
function locateDwell(routes, index) {
	const segment = routes[index]?.[0];
	return segment ? { segment, rate: 0 } : null;
}

/**
 * 距離 pos(区間先頭からの累積, m)に対応する route 片と、その中での割合。
 * 距離は路線形状から求めたメートルで測る。routes の length や形状の rate は
 * 緯度経度をそのまま使った値で、東西と南北で 1 度あたりの実距離が違うため、速度が方角で変わってしまう
 */
function pickPiece(pieces, pos) {
	for (const { piece, start, len } of pieces) {
		if (pos <= start + len) {
			return { segment: piece, rate: len === 0 ? 0 : (pos - start) / len };
		}
	}
	return null;
}

/** routes の片 piece のメートル長。path に無い片は null */
function pieceMeters(path, piece) {
	return path.byPiece.get(piece)?.len ?? null;
}

/** routes[m] の片を (piece, start, len) の列に並べる。distance は累積長。作れなければ null */
function collectPieces(path, routes, from, to) {
	const pieces = [];
	let distance = 0;
	for (let m = from; m < to; m++) {
		if (!routes[m]) return null;
		for (const piece of routes[m]) {
			const len = pieceMeters(path, piece);
			if (len == null) return null;
			pieces.push({ piece, start: distance, len });
			distance += len;
		}
	}
	return { pieces, distance };
}

/**
 * 移動中の位置。前後の「停車駅」までの区間全体に加減速をかける(通過駅では減速しない)。
 * k は出発駅の添字
 */
function locateMoving(timed, routes, path, k, sec) {
	if (!timed[k + 1]) return null;
	let j0 = k;
	while (j0 > 0 && timed[j0].stopType === 'pass') j0--;
	let j1 = k + 1;
	while (j1 < timed.length - 1 && timed[j1].stopType === 'pass') j1++;
	const t0 = timed[j0].dep ?? timed[j0].arr;
	const T = (timed[j1].arr ?? timed[j1].dep) - t0;

	const collected = collectPieces(path, routes, j0, j1);
	if (!collected) return null;
	const { pieces, distance } = collected;
	if (!(distance > 0)) return null;

	if (T > 0) {
		const located = pickPiece(pieces, distance * easedFraction(sec - t0, T));
		if (located) return located;
	}

	// 時刻が不正な場合は直前の駅間だけを等速で動かす
	const period = timed[k + 1].arr - timed[k].dep;
	if (!routes[k] || !(period > 0)) return null;
	const segment = collectPieces(path, routes, k, k + 1);
	if (!segment) return null;
	return pickPiece(segment.pieces, segment.distance * ((sec - timed[k].dep) / period));
}

/**
 * 連結して走っているとみなす列車の組を表すキー。同じキーの列車は 1 つの長い編成として並べる。
 * 向きが逆の列車は、条件が揃っても連結しない(路線と進行方向をキーに含める)。
 * - 停車中: 同じ駅で、同じ種別・同じ発車時刻
 * - 移動中: 同じ種別で、出発駅・出発時刻・次の駅・到着時刻がすべて同じ
 * 同じ組の列車は同じ位置にいるので、そのままだと重なってしまう
 */
function getCoupleKey(train, timed, state, line, dir) {
	if (state.kind === 'dwell') {
		return state.stopId ? `D|${line}|${dir}|${train.type}|${state.stopId}|${state.departure}` : null;
	}
	const from = timed[state.index];
	const to = timed[state.index + 1];
	if (!from || !to) return null;
	return `M|${line}|${dir}|${train.type}|${from.id}|${from.dep}|${to.id}|${to.arr}`;
}

/**
 * 1列車の現在位置。描画に必要な最小限の情報だけを返す
 * (stops など変化しない情報は trainsReady で一度だけ送っている)
 */
function calcTrainPosition(train, sec) {
	const routeReference = routesData.trains[train.number];
	if (!routeReference) return null;
	const routes = routesData.routes[routeReference];
	const timed = getTimedStops(train);

	const state = resolveState(timed, sec);
	const path = getRoutePath(routeReference, routes);
	if (!path) return null;
	const located = state.kind === 'dwell' ? locateDwell(routes, state.index) : locateMoving(timed, routes, path, state.index, sec);
	if (!located) return null;

	const entry = path.byPiece.get(located.segment);
	if (!entry) return null;

	// 片の中の位置も、rate ではなくメートルで進める(速度が方角で変わらないように)
	let centerD = entry.start + entry.len * Math.min(Math.max(located.rate, 0), 1);
	let piece = entry;

	// 折り返す駅に停車している間は、到着したときの向きのまま停車する(発車で向きが変わる)。
	// 向きを先に変えると、編成の前後が入れ替わって見える
	if (state.kind === 'dwell' && entry.index > 0 && path.reverse[entry.index]) {
		piece = path.pieces[entry.index - 1];
		centerD = entry.start;
	}

	const result = {
		number: train.number,
		type: train.type,
		position: routePoint(path, centerD, piece.index), // [lng, lat]
		cars: null, // 退避の段数が決まってから calcPositions で作る
		stoppingSta: state.kind === 'dwell' ? state.stopId : null,
		// 退避の判定用(同じ駅・同じ路線・同じ向きかどうか)
		siding: 0,
		sidingKey: state.kind === 'dwell' && state.stopId ? `${state.stopId}|${piece.line}|${piece.dir}` : null,
		// 同じ種別・同じ発車時刻の列車(連結とみなす)は同じ段に並べるための組
		stackKey: state.kind === 'dwell' && state.stopId ? `${train.type}|${state.departure}` : null,
		// 始発駅・終着駅は除く途中駅で、停車時間が長い列車
		waiting: state.kind === 'dwell' && state.index > 0 && state.stopType === 'stop' && state.dwellSec >= PASS_WAIT_DWELL_SEC,
	};
	return { result, path, centerD, hint: piece.index, carCount: getCarCount(train.number), coupleKey: getCoupleKey(train, timed, state, piece.line, piece.dir) };
}

/**
 * 退避の段数 siding を決める。
 * - 同じ駅・同じ路線・同じ向きに停車している列車は、上位の種別ほど本線(0 段)に近く、下位ほど左へ離れる
 *   (種別の上下は types.json の並び順。後ろほど上位)
 * - 停車時間が長い列車(通過待ち)は、単独でも必ず 1 段以上離れ、通常の停車列車より外側に並ぶ
 * - 同じ種別で同じ発車時刻の列車(連結)は 1 つの組として同じ段に置く
 */
function assignSidings(results) {
	const stations = new Map();
	for (const result of results) {
		if (!result.sidingKey) continue;
		if (!stations.has(result.sidingKey)) stations.set(result.sidingKey, new Map());
		const stacks = stations.get(result.sidingKey);
		if (!stacks.has(result.stackKey)) stacks.set(result.stackKey, []);
		stacks.get(result.stackKey).push(result);
	}

	const byPriority = (a, b) =>
		(typePriorities[b[0].type] ?? 0) - (typePriorities[a[0].type] ?? 0) || String(a[0].number).localeCompare(String(b[0].number));
	for (const stacks of stations.values()) {
		const units = [...stacks.values()];
		const normal = units.filter((unit) => !unit[0].waiting).sort(byPriority);
		const waiting = units.filter((unit) => unit[0].waiting).sort(byPriority);
		const place = (unit, slot) => {
			for (const result of unit) result.siding = slot;
		};
		normal.forEach((unit, index) => place(unit, index));
		const firstWaitingSlot = Math.max(1, normal.length);
		waiting.forEach((unit, index) => place(unit, firstWaitingSlot + index));
	}
	for (const result of results) {
		delete result.sidingKey;
		delete result.stackKey;
		delete result.waiting;
	}
}

/**
 * 連結している列車(同じ coupleKey)を、進行方向に前後へつなげて並べる。
 * 並び順は列車番号順。同じ時刻表の列車は同じ位置にいるので、中心を編成の長さ(両数が違えば編成ごとの長さ)ぶんずつずらす
 */
function coupleTrains(calculated) {
	const groups = new Map();
	for (const entry of calculated) {
		if (!entry.coupleKey) continue;
		if (!groups.has(entry.coupleKey)) groups.set(entry.coupleKey, []);
		groups.get(entry.coupleKey).push(entry);
	}
	for (const group of groups.values()) {
		if (group.length < 2) continue;
		group.sort((a, b) => String(a.result.number).localeCompare(String(b.result.number)));
		// 全体の長さ(編成の長さ + 連結部の隙間)の中央が、もとの位置になるように並べる
		const lengths = group.map((entry) => trainLengthM(entry.carCount));
		const total = lengths.reduce((p, c) => p + c, 0) + (group.length - 1) * CAR_GAP_M;
		let head = -total / 2;
		group.forEach((entry, index) => {
			entry.centerD += head + lengths[index] / 2;
			head += lengths[index] + CAR_GAP_M;
			// 三角形表示では連結せず重ねるので、ずらす前の位置も残す
			entry.result.basePosition = entry.result.position;
			entry.result.position = routePoint(entry.path, entry.centerD, entry.hint);
		});
	}
}

function calcPositions(sec) {
	const calculated = [];
	for (const train of trains) {
		if (!(train.startAt <= sec && sec <= train.endAt)) continue;
		const entry = calcTrainPosition(train, sec);
		if (entry) calculated.push(entry);
	}
	coupleTrains(calculated);
	const results = calculated.map((entry) => entry.result);
	assignSidings(results);
	for (const { result, path, centerD, hint, carCount } of calculated) {
		result.cars = calcCars(path, centerD, hint, LANE_OFFSET_M + result.siding * SIDING_SPACING_M, carCount);
	}
	return results;
}

function getStoppedTrainIndicesByStation(trains) {
	const indicesByStation = {};
	for (const [index, train] of trains.entries()) {
		if (!train.stoppingSta) continue;
		(indicesByStation[train.stoppingSta] ??= []).push(index);
	}
	return indicesByStation;
}

self.addEventListener('message', ({ data }) => {
	switch (data.type) {
		case 'setOuds': {
			if (!data.ouds) break;
			setTrains(data.ouds);
			// 変化しない情報(stops など)は一度だけ送り、毎フレームの転送量を減らす
			self.postMessage({ type: 'trainsReady', trains: Array.from(trains) });
			break;
		}
		case 'calcPosition': {
			if (!trains) break;
			const result = calcPositions(normalizeSec(data.sec));
			self.postMessage({
				type: 'calcPositionResult',
				data: result,
				stoppedTrainIndicesByStation: getStoppedTrainIndicesByStation(result),
				sec: data.sec,
			});
			break;
		}
		default:
			break;
	}
});
