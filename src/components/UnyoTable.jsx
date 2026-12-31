import React from 'react';

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, CircularProgress, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useAtomValue } from 'jotai';

import { settingsAtom } from '../atom/atom.js';
import { searchTrainInfoByNumber } from '../utils/formatStops.js';

import stations from '../data/stations.json';
import typesData from '../data/types.json';
import unyoData from '../data/unyo.json';
import TrainStopsDialog from './TrainStopsDialog.jsx';

const keys = Object.keys(unyoData);
const stationName = (id) => stations[id]?.name ?? id;
const baseNumber = (no) => no.replace(/-[fr]$/, '');

const typesOrder = Object.keys(typesData).reduce((acc, name, index) => {
	acc[name] = index;
	return acc;
}, {});

// 翌日の運用をたどって、つながっている運用(循環)ごとに分ける
function toLoops(units) {
	const byId = new Map(units.map((u) => [u.id, u]));
	const seen = new Set();
	const loops = [];
	for (const start of units) {
		const loop = [];
		let u = start;
		while (u && !seen.has(u.id)) {
			seen.add(u.id);
			loop.push(u);
			u = byId.get(u.night.next);
		}
		if (loop.length) loops.push(loop);
	}
	return loops;
}

const trainCache = new Map();
// 列番ごとの種別は一度調べたら使い回す
const typeCache = new Map();

async function fetchType(no) {
	if (!typeCache.has(no)) {
		const train = await searchTrainInfoByNumber(no);
		trainCache.set(no, { ...train.train, line: train.line });
		typeCache.set(no, train?.typeName);
	}
	return [no, typeCache.get(no)];
}

function useTrainTypes(units) {
	const [types, setTypes] = React.useState(null);

	React.useEffect(() => {
		let active = true;
		setTypes(null);
		const numbers = [...new Set(units.flatMap((u) => u.trains.map(baseNumber)))];
		Promise.allSettled(numbers.map(fetchType)).then((results) => {
			if (!active) return;
			setTypes(new Map(results.filter((r) => r.status === 'fulfilled').map((r) => r.value)));
		});
		return () => {
			active = false;
		};
	}, [units]);

	return types;
}

function TrainChip({ no, typeName, theme, handleClick }) {
	const side =
		no.endsWith('-f') ? '前'
		: no.endsWith('-r') ? '後'
		: null;
	const isDeadhead = typeName === '回送' || /^K\d/.test(no);
	const color = typesData[typeName]?.color[theme] ?? 'gray';

	return (
		<Box
			title={typeName}
			sx={{
				width: '5rem',
				py: 0.5,
				borderRadius: 1,
				textAlign: 'center',
				fontVariantNumeric: 'tabular-nums',
				fontWeight: 600,
				fontSize: '0.875rem',
				border: '2px solid',
				borderColor: isDeadhead ? 'text.disabled' : color,
				borderStyle: isDeadhead ? 'dashed' : 'solid',
				background: isDeadhead ? 'transparent' : color,
				color:
					isDeadhead ? 'text.secondary'
					: theme === 'light' ? 'white'
					: 'black',
				cursor: 'pointer',
			}}
			onClick={() => {
				handleClick(no.split('-')[0]);
			}}
		>
			{baseNumber(no)}
			{side && (
				<Box component='span' sx={{ ml: 0.5, fontSize: '0.7rem' }}>
					{side}
				</Box>
			)}
		</Box>
	);
}

function Night({ night, isLast, onJump }) {
	const text = night.type === 'deadhead' ? `回送 ${stationName(night.from)} → ${stationName(night.to)}` : `${stationName(night.station)}に留置`;

	return (
		<Stack direction='row' flexWrap='wrap' alignItems='center' columnGap={1.5} sx={{ mt: 0.75 }}>
			<Typography variant='body2' color='text.secondary'>
				{text}
			</Typography>
			<Box
				component='button'
				onClick={() => onJump(night.next)}
				sx={{
					p: 0,
					border: 0,
					background: 'none',
					cursor: 'pointer',
					font: 'inherit',
					fontSize: '0.875rem',
					color: 'primary.main',
					textDecoration: 'underline',
				}}
			>
				翌日は {night.next}
			</Box>
		</Stack>
	);
}

export default function UnyoTable() {
	const [tabValue, setTabValue] = React.useState(0);
	const [selected, setSelected] = React.useState(null);
	// 閉じている運用の番号(最初はすべて開いている)
	const [closed, setClosed] = React.useState(() => new Set());

	const [clickedTrain, setClickedTrain] = React.useState(null);
	const [isOpenDialog, setIsOpenDialog] = React.useState(false);

	const theme = useAtomValue(settingsAtom).general.theme;
	const units = unyoData[keys[tabValue]];
	const types = useTrainTypes(units);
	const loops = React.useMemo(() => toLoops(units), [units]);

	const setOpen = (ids, open) => {
		setClosed((prev) => {
			const next = new Set(prev);
			ids.forEach((id) => (open ? next.delete(id) : next.add(id)));
			return next;
		});
	};

	const jumpTo = (id) => {
		setSelected(id);
		setOpen([id], true);
		document.getElementById(`unyo-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	};

	const usedTypes = types ? [...new Set(types.values())].filter((t) => typesData[t]) : [];

	const handleTrainClick = (no) => {
		if (!trainCache.has(no)) return;
		setClickedTrain(no);
		setIsOpenDialog(true);
	};

	return (
		<>
			<Tabs
				value={tabValue}
				onChange={(_, value) => {
					setTabValue(value);
					setSelected(null);
				}}
				variant='scrollable'
				scrollButtons='auto'
				allowScrollButtonsMobile
				sx={{ borderBottom: 1, borderColor: 'divider', mb: 1 }}
			>
				{keys.map((key) => (
					<Tab key={key} label={key} sx={{ textTransform: 'none', minWidth: 56 }} />
				))}
			</Tabs>

			{!types ?
				<Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
					<CircularProgress />
				</Box>
			:	<>
					<Stack direction='row' flexWrap='wrap' gap={2} sx={{ px: 1, py: 1 }}>
						{usedTypes
							.toSorted((a, b) => typesOrder[a] - typesOrder[b])
							.map((name) => (
								<Stack key={name} direction='row' alignItems='center' gap={0.5}>
									<Box sx={{ width: 12, height: 12, borderRadius: 0.5, background: typesData[name].color[theme] }} />
									<Typography variant='caption'>{name}</Typography>
								</Stack>
							))}
					</Stack>

					<Stack direction='row' justifyContent='flex-end' gap={1} sx={{ mb: 1 }}>
						<Button
							size='small'
							onClick={() =>
								setOpen(
									units.map((u) => u.id),
									true,
								)
							}
						>
							すべて開く
						</Button>
						<Button
							size='small'
							onClick={() =>
								setOpen(
									units.map((u) => u.id),
									false,
								)
							}
						>
							すべて閉じる
						</Button>
					</Stack>

					{loops.map((loop) => (
						<Box key={loop[0].id} component='section' sx={{ mb: 4, pl: 1, borderLeft: 4, borderColor: 'primary.main' }}>
							<Typography variant='subtitle1' component='h2' sx={{ fontWeight: 700, mb: 0.5 }}>
								{loop[0].id}〜{loop[loop.length - 1].id}
							</Typography>
							{loop.map((u, index) => (
								<Accordion
									key={u.id}
									id={`unyo-${u.id}`}
									expanded={!closed.has(u.id)}
									onChange={(_, open) => setOpen([u.id], open)}
									disableGutters
									slotProps={{ transition: { unmountOnExit: true } }}
									sx={{ backgroundColor: selected === u.id ? 'action.selected' : undefined }}
								>
									<AccordionSummary expandIcon={<ExpandMoreIcon />}>
										<Stack direction='row' alignItems='baseline' flexWrap='wrap' columnGap={2}>
											<Typography variant='h6' component='span' sx={{ fontWeight: 700, width: '4rem' }}>
												{u.id}
											</Typography>
											<Typography variant='body2' color='text.secondary'>
												{baseNumber(u.trains[0])}〜{baseNumber(u.trains[u.trains.length - 1])}（{u.trains.length}本） {u.cars}
												両
											</Typography>
										</Stack>
									</AccordionSummary>
									<AccordionDetails>
										<Stack direction='row' flexWrap='wrap' gap={0.75}>
											{u.trains.map((no, i) => (
												<TrainChip
													key={`${no}-${i}`}
													no={no}
													typeName={types.get(baseNumber(no))}
													theme={theme}
													handleClick={handleTrainClick}
												/>
											))}
										</Stack>
										<Night night={u.night} isLast={index === loop.length - 1} onJump={jumpTo} />
									</AccordionDetails>
								</Accordion>
							))}
						</Box>
					))}
				</>
			}
			<TrainStopsDialog
				dep={{
					multilayer: false,
					train: trainCache.get(clickedTrain),
					typeName: typeCache.get(clickedTrain),
					terminal: null,
				}}
				line={trainCache.get(clickedTrain)?.line}
				time={0}
				isShowDialog={isOpenDialog}
				onClose={() => setIsOpenDialog(false)}
			/>
		</>
	);
}
