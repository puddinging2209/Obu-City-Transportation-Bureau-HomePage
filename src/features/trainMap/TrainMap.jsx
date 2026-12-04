import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CloseIcon from '@mui/icons-material/Close';
import LayersIcon from '@mui/icons-material/Layers';
import MenuIcon from '@mui/icons-material/Menu';
import SearchIcon from '@mui/icons-material/Search';
import { Autocomplete, Box, CircularProgress, Fab, InputAdornment, Stack, TextField, Typography, Zoom } from '@mui/material';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { AttributionControl, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import React from 'react';
import Map from 'react-map-gl/maplibre';
import { settingsAtom } from '../../atom/atom.js';
import { BottomSheet } from './components/BottomSheet';
import { LayersControl } from './components/LayersControl';
import { LoginButton } from './components/LoginButton';
import { TimeControl } from './components/TimeControl';
import { TrainInfo } from './components/TrainInfo';
import TrainPopup from './components/TrainPopup';
import { layers, layersEnabledAtom, updateLayerEnabledAtom } from './states/layers';
import { clearBottomSheetAtom, setBottomSheetComponentAtom, setBottomSheetTitleAtom } from './states/sheet';
import { simulationTimeGetterAtom, timeAtom } from './states/time';

setWorkerUrl(maplibreWorkerUrl);

function getStoppedTrains(trains, stoppingSta, stoppedTrainIndicesByStation, previousStoppedTrains = []) {
	if (!stoppingSta) return [];

	const stoppedTrains = (stoppedTrainIndicesByStation?.[stoppingSta] ?? []).map((index) => trains[index]);
	if (
		stoppedTrains.length === previousStoppedTrains.length &&
		stoppedTrains.every((train, index) => train.number === previousStoppedTrains[index].number)
	) {
		return previousStoppedTrains;
	}

	return stoppedTrains.map((train) => ({ ...train, position: [...train.coordinate].reverse() }));
}

function normalizeTrainPosition(position) {
	const [first, second] = position;
	return Math.abs(first) <= 90 && Math.abs(second) > 90 ? [second, first] : [...position];
}

function TrainMapContent({ mapTheme }) {
	const date = new Date();
	const store = useStore();
	const containerRef = React.useRef();
	const mapRef = React.useRef(null);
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

	const { updateInterval } = useAtomValue(settingsAtom).map;
	const effectiveUpdateInterval = true ? updateInterval : 100;

	// ★ 追従ポップアップ用のState
	const [activeTrain, setActiveTrain] = React.useState(null); // { id, position: [lng, lat], type, rawTrainData }
	const [isTracking, setIsTracking] = React.useState(false);
	const [searchTrains, setSearchTrains] = React.useState([]);
	const [trainSearchInput, setTrainSearchInput] = React.useState('');
	const [showTrainSearch, setShowTrainSearch] = React.useState(false);
	const currentTrainsRef = React.useRef({ trains: [], sec: 0 });
	const searchTrainOptionsRef = React.useRef([]);
	const showTrainSearchRef = React.useRef(showTrainSearch);
	showTrainSearchRef.current = showTrainSearch;
	const isTrackingRef = React.useRef(isTracking);
	isTrackingRef.current = isTracking;
	const isPointerDownRef = React.useRef(false);
	const pointerStartRef = React.useRef(null);

	// ★ イベントリスナー内で常に最新の activeTrain.id を参照できるようにするためのRef
	const activeTrainIdRef = React.useRef(null);
	activeTrainIdRef.current = activeTrain?.id;

	// ★ ポップアップ内のボタンからボトムシートを開く処理
	const handleOpenBottomSheet = (trainData) => {
		setBottomSheetContent(TrainInfo, { train: trainData });
		setBottomSheetTitle('列車情報');
	};

	const handleSwitchTrain = (nextTrain, stoppedTrains) => {
		setActiveTrain((prev) => ({
			...prev,
			id: nextTrain.number,
			position: nextTrain.position,
			rawTrainData: nextTrain,
			stoppedTrains,
		}));
	};

	const mapHandle = (mapEl) => {
		if (!mapEl) {
			return;
		}
		mapRef.current = mapEl;
		mapEl.on('load', async () => {
			const map = mapEl.getMap();
			map.addControl(new NavigationControl());
			map.addControl(new AttributionControl({ compact: true }), 'top-left');

			for (const l of layers.toReversed()) {
				try {
					// ★ 列車レイヤー初期化用に関数を拡張して引数を渡す
					const layer = await l({
						map,
						store,
						mapTheme,
						onSelectTrain: (trainInfo) => {
							setActiveTrain(trainInfo);
						},
						onUpdateActiveTrain: ({ points, trains, stoppedTrainIndicesByStation, sec }) => {
							currentTrainsRef.current.trains = trains;
							currentTrainsRef.current.sec = sec;
							if (showTrainSearchRef.current) {
								refreshSearchTrainOptions();
							}
							if (!activeTrainIdRef.current) return;

							const currentTrain = points.find((p) => p.id === activeTrainIdRef.current);
							if (currentTrain) {
								setActiveTrain((prev) => {
									if (!prev) return null;
									const currentTrainData = trains.find((train) => train.number === activeTrainIdRef.current);
									const stoppedTrains = getStoppedTrains(
										trains,
										currentTrainData?.stoppingSta,
										stoppedTrainIndicesByStation,
										prev.stoppedTrains,
									);
									if (prev.position[0] === currentTrain.position[0] && prev.position[1] === currentTrain.position[1]) {
										return { ...prev, sec, stoppedTrains };
									}
									return { ...prev, sec, position: currentTrain.position, stoppedTrains };
								});
								if (isTrackingRef.current && !isPointerDownRef.current) {
									jumpToPos(currentTrain.position);
								}
								return;
							}

							setActiveTrain((prev) => {
								if (!prev) return null;
								const nextTrainNumber = prev.rawTrainData?.nextTrainNum;
								if (!nextTrainNumber) {
									return null;
								}

								const nextTrain = trains?.find((t) => String(t.number) === String(nextTrainNumber));
								if (!nextTrain) {
									return null;
								}

								if (isTrackingRef.current && !isPointerDownRef.current) {
									jumpToPos(nextTrain.coordinate);
								}

								return {
									id: nextTrain.number,
									sec,
									position: [...nextTrain.coordinate].reverse(),
									type: nextTrain.type,
									rawTrainData: nextTrain,
								};
							});
						},
					});

					if (!layer) {
						continue;
					}
					layersRef.current.push(layer);
					const enabled = layersEnabled[layer.id] ?? layer.defaultEnabled;
					enabled ? layer.enable() : layer.disable();
					updateLayerEnabled(layer.id, enabled);
				} catch (e) {
					console.error(e);
				}
			}
			layersRef.current.reverse();
			setIsLoading(false);
		});
	};

	React.useEffect(() => {
		let id;
		let latestUpdatedAt = 0;
		const tick = (now) => {
			if (now - latestUpdatedAt >= effectiveUpdateInterval) {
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
	}, [layersRef, timeState, layersEnabled, effectiveUpdateInterval]);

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

	function jumpToPos(pos) {
		if (!pos) return;
		mapRef.current?.getMap().jumpTo({ center: normalizeTrainPosition(pos), essential: true });
	}

	function getSearchTrainOptions() {
		return currentTrainsRef.current.trains
			.filter((train) => train.coordinate)
			.map(({ number, type }) => ({ number, type }));
	}

	function refreshSearchTrainOptions() {
		const trains = currentTrainsRef.current.trains;
		const previous = searchTrainOptionsRef.current;
		let index = 0;
		let hasChanged = false;
		for (const train of trains) {
			if (!train.coordinate) continue;
			if (previous[index]?.number !== train.number || previous[index]?.type !== train.type) {
				hasChanged = true;
				break;
			}
			index++;
		}
		if (!hasChanged && index === previous.length) {
			return;
		}

		const options = getSearchTrainOptions();
		searchTrainOptionsRef.current = options;
		setSearchTrains(options);
	}

	function selectSearchTrain(option) {
		if (!option) return;
		const { trains, sec } = currentTrainsRef.current;
		const train = trains.find((candidate) => String(candidate.number) === String(option.number));
		if (!train) return;
		const position = normalizeTrainPosition(train.coordinate);
		const stoppedTrains =
			train.stoppingSta ?
				trains
					.filter((stoppedTrain) => stoppedTrain.stoppingSta === train.stoppingSta)
					.map((stoppedTrain) => ({ ...stoppedTrain, position: [...stoppedTrain.coordinate].reverse() }))
			:	[];
		setActiveTrain({
			id: train.number,
			sec,
			position,
			rawTrainData: train,
			stoppedTrains,
		});
		jumpToPos(position);
		setIsTracking(true);
	}

	function startPointerInteraction(event) {
		isPointerDownRef.current = true;
		pointerStartRef.current = event.point;
	}

	function updatePointerInteraction(event) {
		if (!isPointerDownRef.current || !pointerStartRef.current) return;
		if (!isTrackingRef.current) return;

		const dx = event.point.x - pointerStartRef.current.x;
		const dy = event.point.y - pointerStartRef.current.y;
		if (dx * dx + dy * dy >= 16) {
			isPointerDownRef.current = false;
			pointerStartRef.current = null;
			setIsTracking(false);
		}
	}

	function endPointerInteraction() {
		isPointerDownRef.current = false;
		pointerStartRef.current = null;
	}

	return (
		<Box ref={containerRef} sx={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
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
					}}
				>
					<CircularProgress></CircularProgress>
				</Box>
			:	<></>}
			<Map
				key={mapTheme}
				ref={mapHandle}
				initialViewState={{
					latitude: 35.008614536,
					longitude: 136.9621485834,
					zoom: 10,
				}}
				attributionControl={false}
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
				{/* ★ activeTrainが存在するときだけポップアップを表示 */}
				{activeTrain && (
					<TrainPopup
						train={activeTrain}
						setActiveTrain={setActiveTrain}
						handleOpenBottomSheet={handleOpenBottomSheet}
						handleSwitchTrain={handleSwitchTrain}
						isTracking={isTracking}
						setIsTracking={setIsTracking}
					></TrainPopup>
				)}
			</Map>
			{showTrainSearch && (
				<Autocomplete
					options={searchTrains}
					value={null}
					inputValue={trainSearchInput}
					onInputChange={(_event, value) => setTrainSearchInput(value)}
					onChange={(_event, train) => selectSearchTrain(train)}
					getOptionLabel={(train) => String(train.number)}
					filterOptions={(options, { inputValue }) => {
						const query = inputValue.trim().toLowerCase();
						return query ? options.filter((train) => String(train.number).toLowerCase().includes(query)) : [];
					}}
					noOptionsText={trainSearchInput.trim() ? '該当する列車がありません' : '列車番号を入力してください'}
					renderOption={(props, train) => (
						<Box component='li' {...props} key={train.number}>
							<Typography>{train.number}</Typography>
							<Typography variant='caption' color='text.secondary'>
								{train.type}
							</Typography>
						</Box>
					)}
					renderInput={(params) => (
						<TextField
							{...params}
							placeholder='列車番号を検索'
							inputProps={{ ...params.inputProps, 'aria-label': '列車番号を検索' }}
							InputProps={{
								...params.InputProps,
								startAdornment: (
									<>
										<InputAdornment position='start'>
											<SearchIcon fontSize='small' />
										</InputAdornment>
										{params.InputProps.startAdornment}
									</>
								),
							}}
						/>
					)}
					sx={{
						position: 'absolute',
						top: 40,
						right: 48,
						width: { xs: 'calc(100% - 56px)', sm: 320 },
						zIndex: 1,
					}}
				/>
			)}
			<Stack
				sx={{
					position: 'absolute',
					left: '16px',
					bottom: '16px',
				}}
				spacing={2}
			>
				<Zoom in={isFabsOpen} unmountOnExit style={{ transitionDelay: isFabsOpen ? '200ms' : '0ms' }}>
					<Fab
						onClick={() => {
							if (showTrainSearch) {
								setShowTrainSearch(false);
								setTrainSearchInput('');
							} else {
								refreshSearchTrainOptions();
								setShowTrainSearch(true);
							}
						}}
					>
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
