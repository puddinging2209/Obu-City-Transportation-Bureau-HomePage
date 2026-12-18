import { atom } from 'jotai';
import { setSecondAtom } from './time';

/**
 * 選択中の列車(ポップアップの対象であり、追従の対象でもある)
 * { id, sec, position: [lng, lat], rawTrainData, stoppedTrains? } | null
 * ポップアップを閉じても、追従中ならそのまま保持して追従を続ける
 */
export const activeTrainAtom = atom(null);
/** ポップアップを表示するか */
export const isTrainPopupOpenAtom = atom(false);
export const activeTrainIdAtom = atom((get) => get(activeTrainAtom)?.id ?? null);
export const activeTrainPositionAtom = atom((get) => get(activeTrainAtom)?.position ?? null);

/** 選択中の列車を地図の中心に追従させるか */
export const isTrackingAtom = atom(false);

/** 列車番号検索。候補は走行中かどうかに関わらず全列車 { number, type, startAt, endAt }[] */
export const isTrainSearchOpenAtom = atom(false);
export const searchTrainOptionsAtom = atom([]);

/** 地図のポインタ操作中の状態。再描画を伴わないので atom にしない */
export const pointerState = { isDown: false, start: null };

/**
 * 最新の計算結果。毎フレーム更新されるので atom にはせず、
 * 選択・検索のときだけここから引く
 */
export const trainSnapshot = { trains: [], stoppedTrainIndicesByStation: {}, sec: 0 };

/** 同じ駅に停車中の列車一覧。前回と同じ顔ぶれなら前回の配列を返して再描画を避ける */
function getStoppedTrains(trains, stoppingSta, stoppedTrainIndicesByStation, previous = []) {
	if (!stoppingSta) return [];

	const stopped = (stoppedTrainIndicesByStation?.[stoppingSta] ?? []).map((index) => trains[index]);
	if (stopped.length === previous.length && stopped.every((train, index) => train.number === previous[index].number)) {
		return previous;
	}
	return stopped;
}

function toActiveTrain(train, sec, stoppedTrains) {
	return { id: train.number, sec, position: train.position, type: train.type, rawTrainData: train, stoppedTrains };
}

/** 列車番号から選択する(地図クリック・検索)。track=true なら追従も開始する */
export const selectTrainAtom = atom(null, (get, set, trainNumber, { track = false } = {}) => {
	const { trains, stoppedTrainIndicesByStation, sec } = trainSnapshot;
	const train = trains.find((t) => String(t.number) === String(trainNumber));
	if (!train) return;
	set(activeTrainAtom, toActiveTrain(train, sec, getStoppedTrains(trains, train.stoppingSta, stoppedTrainIndicesByStation)));
	set(isTrainPopupOpenAtom, true);
	if (track) set(isTrackingAtom, true);
});

/** 同じ駅に停車中の別の列車に切り替える */
export const switchTrainAtom = atom(null, (get, set, nextTrain, stoppedTrains) => {
	set(activeTrainAtom, (prev) => ({
		...prev,
		id: nextTrain.number,
		position: nextTrain.position,
		rawTrainData: nextTrain,
		stoppedTrains,
	}));
	set(isTrainPopupOpenAtom, true);
});

/**
 * ポップアップを閉じる。追従中は選択を残して追従を続け、追従していなければ選択も解除する
 * (追従をやめたときの解除は syncTrainsAtom が行う)
 */
export const closeTrainPopupAtom = atom(null, (get, set) => {
	set(isTrainPopupOpenAtom, false);
	if (!get(isTrackingAtom)) set(activeTrainAtom, null);
});

/** 検索で選んだが、まだ走っていない列車。発車時刻に時計を合わせたあと、現れたら選択して追従する */
const pendingSearch = { number: null, expiresAt: 0 };
const PENDING_SEARCH_TIMEOUT_MS = 5000;

/**
 * 列車検索で選択する。走行中ならそのまま追従を始め、
 * 走っていなければ発車時刻に時計を合わせて、現れた時点で追従を始める
 */
export const searchSelectTrainAtom = atom(null, (get, set, option) => {
	const running = trainSnapshot.trains.some((t) => String(t.number) === String(option.number));
	if (running) {
		pendingSearch.number = null;
		set(selectTrainAtom, option.number, { track: true });
		return;
	}
	pendingSearch.number = option.number;
	pendingSearch.expiresAt = performance.now() + PENDING_SEARCH_TIMEOUT_MS;
	set(setSecondAtom, option.startAt);
});

/** 選択中の列車を最新の位置に更新する。終着していれば次の列車へ引き継ぐ */
function followActiveTrain(prev, { trains, stoppedTrainIndicesByStation, sec }) {
	if (!prev) return null;

	const current = trains.find((t) => t.number === prev.id);
	if (current) {
		const stoppedTrains = getStoppedTrains(trains, current.stoppingSta, stoppedTrainIndicesByStation, prev.stoppedTrains);
		const samePosition = prev.position[0] === current.position[0] && prev.position[1] === current.position[1];
		return samePosition ? { ...prev, sec, stoppedTrains } : { ...prev, sec, position: current.position, stoppedTrains };
	}

	const nextTrainNumber = prev.rawTrainData?.nextTrainNum;
	if (!nextTrainNumber) return null;
	const nextTrain = trains.find((t) => String(t.number) === String(nextTrainNumber));
	return nextTrain ? toActiveTrain(nextTrain, sec) : null;
}

/** 列車レイヤーが計算結果を受け取るたびに呼ぶ */
export const syncTrainsAtom = atom(null, (get, set, { trains, stoppedTrainIndicesByStation, sec }) => {
	trainSnapshot.trains = trains;
	trainSnapshot.stoppedTrainIndicesByStation = stoppedTrainIndicesByStation;
	trainSnapshot.sec = sec;

	if (pendingSearch.number !== null) {
		if (performance.now() > pendingSearch.expiresAt) {
			pendingSearch.number = null;
		} else if (trains.some((t) => String(t.number) === String(pendingSearch.number))) {
			const number = pendingSearch.number;
			pendingSearch.number = null;
			set(selectTrainAtom, number, { track: true });
		}
	}
	const active = get(activeTrainAtom);
	if (!active) return;

	const next = followActiveTrain(active, trainSnapshot);
	if (!next) {
		// 追従していた列車が終着して引き継ぎ先もない
		set(activeTrainAtom, null);
		set(isTrackingAtom, false);
	} else if (!get(isTrainPopupOpenAtom) && !get(isTrackingAtom)) {
		// ポップアップも追従もなくなった選択は解除する
		set(activeTrainAtom, null);
	} else {
		set(activeTrainAtom, next);
	}
});
