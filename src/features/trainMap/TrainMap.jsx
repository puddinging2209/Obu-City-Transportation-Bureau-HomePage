import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CloseIcon from '@mui/icons-material/Close';
import LayersIcon from '@mui/icons-material/Layers';
import MenuIcon from '@mui/icons-material/Menu';
import SearchIcon from '@mui/icons-material/Search';
import { Box, CircularProgress, Fab, Stack, Zoom } from '@mui/material';
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { AttributionControl, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import React from 'react';
import Map, { useMap } from 'react-map-gl/maplibre';
import { settingsAtom } from '../../atom/atom.js';
import { BottomSheet } from './components/BottomSheet';
import { LayersControl } from './components/LayersControl';
import { LoginButton } from './components/LoginButton';
import { TimeControl } from './components/TimeControl';
import { TimeIndicator } from './components/TimeIndicator';
import TrainPopup from './components/TrainPopup';
import { TrainSearch } from './components/TrainSearch';
import { layers, layersEnabledAtom, updateLayerEnabledAtom } from './states/layers';
import { clearBottomSheetAtom, setBottomSheetComponentAtom, setBottomSheetTitleAtom } from './states/sheet';
import { simulationTimeGetterAtom, timeAtom } from './states/time';
import {
	activeTrainIdAtom,
	activeTrainPositionAtom,
	isTrackingAtom,
	isTrainSearchOpenAtom,
	pointerState,
} from './states/train';

setWorkerUrl(maplibreWorkerUrl);

const DEFAULT_UPDATE_FPS = 60;
// requestAnimationFrame の時刻は揺れるので、周期ちょうどを待つと 60fps 指定でも間引かれてしまう
const FRAME_TOLERANCE_MS = 2;

/**
 * 追従を始めたとき・追従する列車が切り替わったときに、地図の中心を列車に合わせる。
 * 追従中の毎フレームの移動は、揺れないよう列車レイヤー側(layers/trains.js)が更新と同じタスクで行う
 */
function TrainTracker() {
	const { current: map } = useMap();
	const store = useStore();
	const isTracking = useAtomValue(isTrackingAtom);
	const activeTrainId = useAtomValue(activeTrainIdAtom);

	React.useEffect(() => {
		const position = store.get(activeTrainPositionAtom);
		if (isTracking && position && !pointerState.isDown) {
			map?.jumpTo({ center: position, essential: true });
		}
	}, [map, store, isTracking, activeTrainId]);

	return null;
}

function TrainMapContent({ mapTheme }) {
	const store = useStore();
	const containerRef = React.useRef();
	const layersRef = React.useRef([]);
	const [isLoading, setIsLoading] = React.useState(true);
	const layersEnabled = useAtomValue(layersEnabledAtom);
	const updateLayerEnabled = useSetAtom(updateLayerEnabledAtom);
	const [isFabsOpen, setIsFabsOpen] = React.useState(false);
	const timeState = useAtomValue(timeAtom);
	const getSimulationTime = useAtomValue(simulationTimeGetterAtom);
	const setBottomSheetContent = useSetAtom(setBottomSheetComponentAtom);
	const setBottomSheetTitle = useSetAtom(setBottomSheetTitleAtom);
	const clearBottomSheet = useSetAtom(clearBottomSheetAtom);
	const setIsTracking = useSetAtom(isTrackingAtom);
	const [showTrainSearch, setShowTrainSearch] = useAtom(isTrainSearchOpenAtom);

	// 更新頻度は 1 秒あたりの更新回数(30, 60 など)で指定する
	const { updateFramerate } = useAtomValue(settingsAtom).map;
	const updateFps = Number(updateFramerate);
	const frameIntervalMs = 1000 / (updateFps > 0 ? updateFps : DEFAULT_UPDATE_FPS);

	// 再レンダリングのたびに ref コールバックが作り直されて 'load' が二重に登録されないよう固定する
	const initializedMapRef = React.useRef(null);
	const mapHandle = React.useCallback(
		(mapEl) => {
			if (!mapEl || initializedMapRef.current === mapEl) return;
			initializedMapRef.current = mapEl;
			mapEl.on('load', async () => {
				const map = mapEl.getMap();
				map.addControl(new NavigationControl());
				map.addControl(new AttributionControl({ compact: true }), 'top-left');

				const enabledStates = store.get(layersEnabledAtom);
				for (const l of layers.toReversed()) {
					try {
						const layer = await l({ map, store, mapTheme });
						if (!layer) continue;
						layersRef.current.push(layer);
						const enabled = enabledStates[layer.id] ?? layer.defaultEnabled;
						enabled ? layer.enable() : layer.disable();
						updateLayerEnabled(layer.id, enabled);
					} catch (e) {
						console.error(e);
					}
				}
				layersRef.current.reverse();
				setIsLoading(false);
			});
		},
		[mapTheme, store, updateLayerEnabled],
	);

	React.useEffect(() => {
		let id;
		let latestUpdatedAt = 0;
		const tick = (now) => {
			if (now - latestUpdatedAt >= frameIntervalMs - FRAME_TOLERANCE_MS) {
				const sec = getSimulationTime();
				layersRef.current.forEach((l) => {
					if (layersEnabled[l.id]) l.update(sec);
				});
				latestUpdatedAt = now;
			}
			id = requestAnimationFrame(tick);
		};
		id = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(id);
	}, [layersRef, timeState, layersEnabled, frameIntervalMs]);

	React.useEffect(() => {
		if (!containerRef.current) return;

		const node = containerRef.current.parentNode.parentNode;
		node.style.padding = '0px';
		node.style.paddingBottom = '0px';
		return () => {
			node.style.padding = null;
			node.style.paddingBottom = null;
			clearBottomSheet();
		};
	}, [containerRef]);

	// 追従中にポインタが一定距離(4px)以上動いたら追従を解除する。タップ中の小さな揺れは無視する
	function startPointerInteraction(event) {
		pointerState.isDown = true;
		pointerState.start = event.point;
	}

	function updatePointerInteraction(event) {
		if (!pointerState.isDown || !pointerState.start) return;
		if (!store.get(isTrackingAtom)) return;

		const dx = event.point.x - pointerState.start.x;
		const dy = event.point.y - pointerState.start.y;
		if (dx * dx + dy * dy >= 16) {
			endPointerInteraction();
			setIsTracking(false);
		}
	}

	function endPointerInteraction() {
		pointerState.isDown = false;
		pointerState.start = null;
	}

	function toggleTrainSearch() {
		setShowTrainSearch(!showTrainSearch);
	}

	return (
		<Box ref={containerRef} sx={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', overscrollBehavior: 'none' }}>
			{isLoading ?
				<Box
					sx={{
						position: 'absolute',
						display: 'flex',
						width: '100%',
						height: '100%',
						background: '#00000044',
						zIndex: 1052,
						justifyContent: 'center',
						alignItems: 'center',
						// 読み込み中はピンチズーム・スクロールなどのタッチ操作を無効にする
						touchAction: 'none',
					}}
				>
					<CircularProgress></CircularProgress>
				</Box>
			:	<></>}
			{/* 地図(列車の deck.gl キャンバス・コントロール・ポップアップを含む)を 1 つの重なり順にまとめ、
			    ログインボタンなど地図の外の要素が必ず列車より手前に出るようにする */}
			<style>{`
				/*
				 * 列車レイヤー(deck.gl の MapboxOverlay)は、著作権表示と同じ左上のコントロール領域に入っていて、
				 * 後から追加されるので著作権表示より手前に描かれてしまう。この領域のコントロールを列車より手前へ出す。
				 * (ズームボタンなど他の領域は、もともと左上より後ろに並ぶので列車より手前になる)
				 */
				.maplibregl-ctrl-top-left .maplibregl-ctrl {
					position: relative;
					z-index: 1;
				}
			`}</style>
			<Box sx={{ position: 'absolute', inset: 0, zIndex: 0, isolation: 'isolate' }}>
				<Map
					key={mapTheme}
					ref={mapHandle}
					initialViewState={{
						latitude: 35.008614536,
						longitude: 136.9621485834,
						zoom: 10,
					}}
					attributionControl={false}
					touchZoomRotate={!isLoading}
					dragPan={!isLoading}
					scrollZoom={!isLoading}
					mapStyle={
						mapTheme === 'dark' ?
							'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
						:	'https://tile.openstreetmap.jp/styles/maptiler-basic-ja/style.json'
					}
					onMouseDown={startPointerInteraction}
					onMouseMove={updatePointerInteraction}
					onMouseUp={endPointerInteraction}
					onMouseLeave={endPointerInteraction}
					onTouchStart={startPointerInteraction}
					onTouchMove={updatePointerInteraction}
					onTouchEnd={endPointerInteraction}
					onDragStart={() => setIsTracking(false)}
				>
					<TrainTracker />
					<TrainPopup />
				</Map>
			</Box>
			{showTrainSearch && <TrainSearch />}
			<Stack
				sx={{
					position: 'absolute',
					left: '16px',
					bottom: '16px',
				}}
				spacing={2}
			>
				<Zoom in={isFabsOpen} unmountOnExit style={{ transitionDelay: isFabsOpen ? '200ms' : '0ms' }}>
					<Fab onClick={toggleTrainSearch}>
						<SearchIcon />
					</Fab>
				</Zoom>

				<Zoom in={isFabsOpen} unmountOnExit style={{ transitionDelay: isFabsOpen ? '100ms' : '0ms' }}>
					<Fab
						onClick={() => {
							setBottomSheetContent(LayersControl, { layers: layersRef.current });
							setBottomSheetTitle('レイヤー表示');
						}}
					>
						<LayersIcon />
					</Fab>
				</Zoom>

				<Zoom in={isFabsOpen} unmountOnExit>
					<Fab
						onClick={() => {
							setBottomSheetContent(TimeControl);
							setBottomSheetTitle('時間操作');
						}}
					>
						<AccessTimeIcon />
					</Fab>
				</Zoom>
				<Fab
					onClick={() => {
						setIsFabsOpen((prev) => !prev);
					}}
				>
					{isFabsOpen ?
						<CloseIcon />
					:	<MenuIcon />}
				</Fab>
			</Stack>
			{layersEnabled.trains && <TimeIndicator></TimeIndicator>}
			<BottomSheet></BottomSheet>
			<LoginButton></LoginButton>
		</Box>
	);
}

function TrainMap() {
	const theme = useAtomValue(settingsAtom).general.theme;
	const mapTheme =
		theme === 'system' ?
			window.matchMedia('(prefers-color-scheme: dark)').matches ?
				'dark'
			:	'light'
		:	theme;

	return <TrainMapContent key={mapTheme} mapTheme={mapTheme} />;
}

export default TrainMap;
