import CloseIcon from '@mui/icons-material/Close';
import LocationPinIcon from '@mui/icons-material/LocationPin';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import { Box, Button, Dialog, DialogTitle, IconButton, List, ListItemButton, ListItemText, Stack, Tooltip, Typography, useTheme } from '@mui/material';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import React from 'react';
import { Popup } from 'react-map-gl/maplibre';
import linesData from '../../../data/lines.json';
import { label } from '../../../utils/Station';
import { toTimeString } from '../../../utils/Time';
import { setBottomSheetComponentAtom, setBottomSheetTitleAtom } from '../states/sheet';
import { setSecondAtom } from '../states/time';
import { activeTrainAtom, closeTrainPopupAtom, isTrackingAtom, isTrainPopupOpenAtom, switchTrainAtom } from '../states/train';
import { TrainInfo } from './TrainInfo';

/** 選択中の列車のポップアップ。選択状態は atom から読む */
export default function TrainPopup() {
	const train = useAtomValue(activeTrainAtom);
	const isOpen = useAtomValue(isTrainPopupOpenAtom);
	return train && isOpen ? <TrainPopupContent train={train} /> : null;
}

function TrainPopupContent({ train }) {
	const setSecond = useSetAtom(setSecondAtom);
	const [isTracking, setIsTracking] = useAtom(isTrackingAtom);
	const closePopup = useSetAtom(closeTrainPopupAtom);
	const switchTrain = useSetAtom(switchTrainAtom);
	const setBottomSheetContent = useSetAtom(setBottomSheetComponentAtom);
	const setBottomSheetTitle = useSetAtom(setBottomSheetTitleAtom);
	const position = train.position;
	const handleOpenBottomSheet = (trainData) => {
		setBottomSheetContent(TrainInfo, { train: trainData });
		setBottomSheetTitle('列車情報');
	};
	const otherStoppedTrains = train.stoppedTrains?.filter((stoppedTrain) => stoppedTrain.number !== train.rawTrainData.number) ?? [];
	const [isStoppedTrainDialogOpen, setIsStoppedTrainDialogOpen] = React.useState(false);
	const sec = train.sec < 10800 ? train.sec + 86400 : train.sec;
	const type = train.rawTrainData.type;
	const terminal = React.useMemo(
		() => (train.rawTrainData.stops.at(-1).id !== 'ct2' ? label(train.rawTrainData.stops.at(-1).id) : '中部国際空港'),
		[train.rawTrainData],
	);
	const currentStop = train.rawTrainData.stops.find((s) => s.arr && s.dep && s.arr <= sec && sec < s.dep) ?? null;
	const currentSegment =
		currentStop ? null : (
			(() => {
				const stops = train.rawTrainData.stops;
				// 運転停車は旅客の停車駅ではないので、前後の停車駅の区間として扱う
				const j = stops.findIndex((s) => s.stopType === 'stop' && !s.operationalStop && s.arr && sec < s.arr);
				for (let i = j - 1; i >= 0; i--) {
					if (stops[i].dep && stops[i].stopType === 'stop' && !stops[i].operationalStop) {
						return [stops[i], stops[j]];
					}
				}
				return null;
			})()
		);

	React.useEffect(() => {
		if (!currentStop) {
			setIsStoppedTrainDialogOpen(false);
		}
	}, [currentStop]);
	const theme = useTheme();
	return (
		<Popup
			className='train-popup'
			longitude={position[0]}
			latitude={position[1]}
			anchor='bottom'
			offset={15}
			closeButton={false}
			closeOnClick={false}
			onClose={closePopup}
		>
			{/* MapLibreの標準CSSをMUIのテーマカラーに上書きするグローバルstyle */}
			<style>{`
				.maplibregl-popup.train-popup {
					z-index: 10 !important;
				}
				.maplibregl-popup-content {
					background-color: ${theme.palette.background.paper} !important;
					box-shadow: ${theme.shadows[4]} !important;
				}
				/* 下の三角形（吹き出しの矢印）の色もテーマに合わせる */
				.maplibregl-popup-anchor-bottom .maplibregl-popup-tip {
					border-top-color: ${theme.palette.background.paper} !important;
				}
			`}</style>
			<Box
				sx={{
					p: 0.5,
				}}
			>
				<IconButton
					size='medium'
					onClick={() => {
						setIsTracking((prev) => !prev);
					}}
					sx={{
						position: 'absolute',
						top: 0,
						left: 0,
						color: isTracking ? '#36f' : '#0a0',
						p: 1,
					}}
				>
					<LocationPinIcon />
				</IconButton>
				<IconButton
					size='medium'
					onClick={closePopup}
					sx={{
						position: 'absolute',
						top: 0,
						right: 0,
						color: '#666',
						p: 1,
					}}
				>
					<CloseIcon fontSize='small' />
				</IconButton>

				<Typography sx={{ fontSize: '14px' }} noWrap>
					{train.id}
				</Typography>
				<Typography sx={{ fontSize: '16px', fontWeight: 'bold' }} noWrap>
					{type} {terminal}行
				</Typography>
				{currentStop ?
					<>
						<Typography sx={{ fontSize: '14px' }} noWrap>
							{label(currentStop.id)} {currentStop.operationalStop ? '運転停車中' : '停車中'}
						</Typography>
						<Stack direction='row' alignItems='center' gap={0.5} display='inline-flex'>
							<Typography
								sx={{ fontSize: '13px' }}
								noWrap
							>{`${toTimeString(currentStop.arr)} > ${toTimeString(currentStop.dep)}`}</Typography>
							<Tooltip title='発車までスキップ'>
								<IconButton size='small' onClick={() => setSecond(currentStop.dep)}>
									<SkipNextIcon></SkipNextIcon>
								</IconButton>
							</Tooltip>
						</Stack>
					</>
					: <>
						<Typography sx={{ fontSize: '14px', wordBreak: 'keep-all' }}>
							{`${label(currentSegment[0].id)} > `}
							<wbr />
							{`${label(currentSegment[1].id)}`}
						</Typography>
						<Typography
							sx={{ fontSize: '13px' }}
							noWrap
						>{`${toTimeString(currentSegment[0].dep)} > ${toTimeString(currentSegment[1].arr)}`}</Typography>
					</>
				}
				<Stack direction='column' spacing={1} sx={{ mt: 0.5 }}>
					<Button
						variant='contained'
						size='small'
						sx={{ fontSize: '11px', py: 0.2, mt: 0.5 }}
						onClick={() => handleOpenBottomSheet(train.rawTrainData)}
					>
						詳細を見る
					</Button>
					{currentStop && (
						<Button
							variant='outlined'
							size='small'
							startIcon={<SwapHorizIcon />}
							sx={{ fontSize: '11px', py: 0.2, mt: 0.5 }}
							onClick={() => setIsStoppedTrainDialogOpen(true)}
							disabled={otherStoppedTrains.length === 0}
						>
							他の停車列車
						</Button>
					)}
				</Stack>
			</Box>
			<Dialog open={isStoppedTrainDialogOpen} onClose={() => setIsStoppedTrainDialogOpen(false)} fullWidth maxWidth='xs'>
				<DialogTitle>{label(currentStop?.id)}に停車中の列車</DialogTitle>
				<List disablePadding>
					{[...(train.stoppedTrains ?? [])]
						.sort((a, b) => a.stops.find((s) => s.id === currentStop?.id).dep - b.stops.find((s) => s.id === currentStop?.id).dep)
						.map((stoppedTrain) => {
							const stoppedTrainTerminal =
								stoppedTrain.stops.at(-1).id !== 'ct2' ? label(stoppedTrain.stops.at(-1).id) : '中部国際空港';
							const isSelected = stoppedTrain.number === train.rawTrainData.number;
							const currentIndex = stoppedTrain.stops.findIndex((s) => s.arr && s.dep && s.arr <= sec && sec < s.dep) ?? null;
							const currentStop = currentIndex !== -1 ? stoppedTrain.stops[currentIndex] : null;
							const lineName = (() => {
								for (let i = currentIndex + 1; i < stoppedTrain.stops.length; i++) {
									const stop = stoppedTrain.stops[i];
									if (stop.stopType === 'stop') return stop.lineName;
								}
								return '';
							})();

							return (
								<ListItemButton
									key={stoppedTrain.number}
									disabled={isSelected}
									onClick={() => {
										setIsStoppedTrainDialogOpen(false);
										switchTrain(stoppedTrain, train.stoppedTrains);
									}}
								>
									<ListItemText
										primary={`${toTimeString(currentStop?.dep)}発 ${stoppedTrain.type} ${stoppedTrainTerminal}行${isSelected ? '（選択中）' : ''}`}
										secondary={`${linesData[lineName].show} ${stoppedTrain.number}`}
									/>
								</ListItemButton>
							);
						})}
				</List>
			</Dialog>
		</Popup>
	);
}
