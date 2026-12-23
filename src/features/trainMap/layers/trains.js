import { IconLayer, SolidPolygonLayer } from '@deck.gl/layers';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { createTheme } from '@mui/material';
import { flushSync } from 'react-dom';
import { settingsAtom } from '../../../atom/atom.js';
import linesData from '../../../data/lines.json';
import typesData from '../../../data/types.json';
import { dia } from '../.././../utils/readOud';
import { isOutOfService } from '../../../utils/Train.js';
import {
	activeTrainAtom,
	activeTrainPositionAtom,
	isTrackingAtom,
	pointerState,
	searchTrainOptionsAtom,
	selectTrainAtom,
	syncTrainsAtom,
} from '../states/train';
import TrainMapWorker from '../trainMapWorker?worker';
import { buildTrainPolygons, calcTrainAngle, createColorResolver, getTypeRank } from './trainShapes';

// 画面外の列車は描画しない。パンしても欠けないよう表示範囲を広げて判定する
const CULLING_PADDING_RATE = 0.3;
const MOVEEND_RENDER_INTERVAL_MS = 100;

// この縮尺より遠いと立体は1px未満で見えないので、従来の三角形アイコンで表示する
const MIN_ZOOM_FOR_3D = 14;
const TRIANGLE_SIZE_PX = { desktop: 26, mobile: 30 };

const theme = createTheme();
function checkIsMobile() {
	if (typeof window === 'undefined') return false;
	return window.matchMedia(theme.breakpoints.down('sm').replace(/^@media\s*/, '')).matches;
}

const LIGHT_SETTINGS = { ambient: 0.65, diffuse: 0.6, shininess: 16, specularColor: [40, 40, 40] };

async function loadOuds() {
	const ids = new Set(
		Object.values(linesData)
			.filter((e) => e.json && e.stations)
			.map((e) => e.json),
	);
	return Promise.all([...ids].map((id) => dia(id)));
}

/** 現在の表示範囲(余白つき)に入っているかを判定する関数を返す */
function createViewFilter(map) {
	const bounds = map.getBounds();
	const west = bounds.getWest();
	const east = bounds.getEast();
	const south = bounds.getSouth();
	const north = bounds.getNorth();
	const padLng = (east - west) * CULLING_PADDING_RATE;
	const padLat = (north - south) * CULLING_PADDING_RATE;
	return ([lng, lat]) => west - padLng <= lng && lng <= east + padLng && south - padLat <= lat && lat <= north + padLat;
}

export async function initializeTrainsLayer({ map, store, mapTheme }) {
	const typeColorMode = mapTheme === 'dark' && store.get(settingsAtom).general.changeTypeColorInDarkToLight ? 'light' : mapTheme;
	const resolveColor = createColorResolver(typeColorMode);

	const worker = new TrainMapWorker();
	let calculationPending = false;
	worker.postMessage({ type: 'setOuds', ouds: await loadOuds() });

	const trainOverlay = new MapboxOverlay({
		interleaved: false,
		layers: [],
	});
	map.addControl(trainOverlay);

	let visible = true;
	let trainDetails = new Map(); // 変化しない列車情報(stops など)。worker から一度だけ受け取る
	let latest = null; // 直近の計算結果
	let lastRenderedAt = 0;

	const isMobile = checkIsMobile();

	/** 立体表示にするか。設定 map.show3d が false、または縮尺が小さいときは従来の三角形 */
	const shouldShow3d = () => store.get(settingsAtom).map?.show3d !== false && map.getZoom() >= MIN_ZOOM_FOR_3D;
	const getVisibleTrains = () => {
		const showOutOfServices = store.get(settingsAtom).general.showOutOfServices;
		return latest.trains.filter((train) => showOutOfServices || !isOutOfService(train.type));
	};
	const updateSearchTrainOptions = () => {
		const showOutOfServices = store.get(settingsAtom).general.showOutOfServices;
		store.set(
			searchTrainOptionsAtom,
			Array.from(trainDetails.values())
				.filter((train) => showOutOfServices || !isOutOfService(train.type))
				.map(({ number, type, startAt, endAt }) => ({ number, type, startAt, endAt })),
		);
	};
	const syncVisibleTrains = () => {
		if (!latest) return;
		const trains = getVisibleTrains();
		const stoppedTrainIndicesByStation = {};
		trains.forEach((train, index) => {
			if (train.stoppingSta) (stoppedTrainIndicesByStation[train.stoppingSta] ??= []).push(index);
		});
		const payload = { trains, stoppedTrainIndicesByStation, sec: latest.sec };
		if (store.get(activeTrainAtom)) {
			flushSync(() => store.set(syncTrainsAtom, payload));
		} else {
			store.set(syncTrainsAtom, payload);
		}
	};

	const select = (e) => {
		if (e.object) store.set(selectTrainAtom, e.object.id);
	};

	/**
	 * 従来の三角形アイコン。
	 * 同じ平面に描くので傾けると z-fighting が起きる。種別ごとにレイヤーを分け、上位の種別を後に並べる
	 * (deck.gl はレイヤーの順に polygon offset をかけるので、後のレイヤーが必ず上に描かれる)
	 */
	const createTriangleLayers = (trains) => {
		const byRank = new Map();
		for (const train of trains) {
			const rank = getTypeRank(train.type);
			if (!byRank.has(rank)) byRank.set(rank, []);
			// 連結した列車は前後にずらさず、同じ位置に重ねる(basePosition は連結前の位置)
			byRank.get(rank).push({ id: train.number, type: train.type, position: train.basePosition ?? train.position, angle: calcTrainAngle(train) });
		}
		return [...byRank.entries()]
			.sort(([a], [b]) => a - b)
			.map(
				([rank, data]) =>
					new IconLayer({
						id: `trains-triangle-${rank}`,
						data,
						pickable: true,
						iconAtlas: './icons/triangle.svg',
						iconMapping: Object.fromEntries(
							Object.values(typesData).map((t, i) => [t.name, { x: i * 100, y: typeColorMode === 'dark' ? 100 : 0, width: 100, height: 100 }]),
						),
						getIcon: (d) => d.type,
						getPosition: (d) => d.position,
						getAngle: (d) => d.angle,
						getSize: () => (isMobile ? TRIANGLE_SIZE_PX.mobile : TRIANGLE_SIZE_PX.desktop),
						billboard: false,
						onClick: select,
					}),
			);
	};

	/** 3両編成の直方体 */
	const create3dLayer = (trains) => {
		const polygons = [];
		trains.forEach((train) => polygons.push(...buildTrainPolygons(train, resolveColor(train.type))));
		// データが空の SolidPolygonLayer(extruded) は deck.gl 内で描画数が -1 になり
		// 「GL_INVALID_VALUE: primcount < 0」になるため、レイヤー自体を作らない
		if (polygons.length === 0) return null;
		return new SolidPolygonLayer({
			id: 'trains-3d',
			data: polygons,
			pickable: true,
			extruded: true,
			getPolygon: (d) => d.polygon,
			getElevation: (d) => d.height,
			getFillColor: (d) => d.color,
			material: LIGHT_SETTINGS,
			onClick: select,
		});
	};

	const renderLayer = () => {
		if (!latest) return;
		lastRenderedAt = performance.now();
		if (!visible) {
			trainOverlay.setProps({ layers: [] });
			return;
		}

		const isInView = createViewFilter(map);
		const showOutOfServices = store.get(settingsAtom).general.showOutOfServices;
		const trainsInView = latest.trains.filter(
			(train) => (showOutOfServices || !isOutOfService(train.type)) && isInView(train.position),
		);
		const layers = shouldShow3d() ? [create3dLayer(trainsInView)] : createTriangleLayers(trainsInView);
		trainOverlay.setProps({ layers: layers.filter(Boolean) });
	};

	/** 選択中の列車を追従する。ポインタ操作中は地図を動かさない */
	const followActiveTrain = () => {
		const position = store.get(activeTrainPositionAtom);
		if (position && store.get(isTrackingAtom) && !pointerState.isDown) {
			map.jumpTo({ center: position });
		}
	};

	const unsubscribeSettings = store.sub(settingsAtom, () => {
		updateSearchTrainOptions();
		syncVisibleTrains();
		renderLayer();
		followActiveTrain();
	});
	map.once('remove', unsubscribeSettings);

	// 移動後に画面外だった列車を表示するため、操作が止まったときも描き直す。
	// 追従中の jumpTo は毎回 moveend を発火するので、直前に描いていれば省く(余白で足りる)
	map.on('moveend', () => {
		if (performance.now() - lastRenderedAt > MOVEEND_RENDER_INTERVAL_MS) renderLayer();
	});

	worker.addEventListener('message', ({ data }) => {
		switch (data.type) {
			case 'trainsReady': {
				trainDetails = new Map(data.trains.map((train) => [train.number, train]));
				updateSearchTrainOptions();
				break;
			}
			case 'calcPositionResult': {
				calculationPending = false;
				// 毎フレーム届く最小限の情報に、変化しない情報を合わせて元の列車オブジェクトに戻す
				const trains = data.data.map((train) => ({ ...trainDetails.get(train.number), ...train }));
				latest = { trains, sec: data.sec };
				syncVisibleTrains();
				renderLayer();
				followActiveTrain();
				break;
			}
		}
	});

	return {
		id: 'trains',
		name: '列車',
		defaultEnabled: true,
		enable() {
			visible = true;
		},
		disable() {
			visible = false;
			trainOverlay.setProps({ layers: [] });
		},
		update(sec) {
			if (!visible || calculationPending) return;
			calculationPending = true;
			worker.postMessage({
				type: 'calcPosition',
				sec,
			});
		},
	};
}
