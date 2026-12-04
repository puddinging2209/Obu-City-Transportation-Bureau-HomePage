import { Box, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useAtomValue } from 'jotai';
import { useNavigate } from 'react-router-dom';

import { settingsAtom } from '../atom/atom.js';
import getDirections from '../utils/getDirections.js';
import { getOperationalStationsMap } from '../utils/operationalRoutesCache.js';

import linesData from '../data/lines.json';
import stationData from '../data/stations.json';
import types from '../data/types.json';

function RouteStationRow({ index, line, stations, lines, onClick, selectedRouteId }) {
	const navigate = useNavigate();
	const theme = useTheme();

	const settings = useAtomValue(settingsAtom);
	const typeColorMode = theme.palette.mode === 'dark' && settings.general.changeTypeColorInDarkToLight ? 'light' : theme.palette.mode;

	const i = index % stations.length;
	const station = stations[i];
	const isEven = index % 2 === 0;

	const isLoop = line.isLoop;

	const linkTo = (sta, line) => {
		const dId = getDirections(sta).findIndex((d) => d.route === line);
		navigate(`/timetable?station=${sta}&direction=${dId === -1 ? 0 : dId}`);
	};
	// operationalRoutes に基づくマージ済み駅リストから乗り換えを判定
	const operationalMap = getOperationalStationsMap();
	const transferRoutes = Object.entries(operationalMap)
		.filter(([routeId, opStations]) => {
			if (routeId === selectedRouteId) return false;
			const indexInOp = opStations.findIndex((s) => s.name === station.name);
			if (indexInOp === -1) return false;

			const prevOp = opStations[indexInOp - 1]?.name;
			const nextOp = opStations[indexInOp + 1]?.name;

			return (
				(prevOp != null && !stations.map((s) => s.name).includes(prevOp)) || (nextOp != null && !stations.map((s) => s.name).includes(nextOp))
			);
		})
		.map(([routeId]) => routeId);

	return (
		<Box
			sx={{
				display: 'flex',
				alignItems: 'center',
				py: 1.25,
				px: 2,
				bgcolor:
					theme.palette.mode === 'light' ?
						isEven ? '#fafafa'
						:	'#fff'
					: isEven ? '#333'
					: '#222',
				minHeight: 64,
				minWidth: 'fit-content',
				width: '100%',
				overflow: 'visible',
			}}
		>
			<Box
				sx={{
					position: 'relative',
					minWidth: '20vw',
					width: lines.length * 30,
					flexShrink: 0,
					height: '100%',
					display: 'flex',
					justifyContent: 'center',
				}}
			>
				{lines.map((line, j) => {
					const type = Object.values(types).find((t) => t.code === line);
					const preStopType = stations[index - 1]?.types?.[line] ?? null;
					const stopType = station.types?.[line];
					const nextStopType = stations[isLoop && index === stations.length - 1 ? 0 : index + 1]?.types?.[line] ?? null;
					return (
						<>
							{stopType !== null && preStopType !== null && (
								<Box
									key={`${line}top`}
									sx={{
										position: 'absolute',
										left: 6 + j * 30,
										bottom: '50%',
										width: 4,
										height: 32,
										bgcolor: type?.color[typeColorMode] || '#999',
										zIndex: 3,
									}}
								/>
							)}

							{(stopType === true || stopType === 'some') && !(preStopType === null && nextStopType === null) && (
								<Box
									key={line}
									sx={{
										position: 'absolute',
										left: j * 30 + (stopType === 'some' ? 2 : 0),
										top: '50%',
										transform: 'translateY(-50%)',
										width: stopType === true ? 16 : 12,
										height: stopType === true ? 16 : 12,
										borderRadius: '50%',
										bgcolor:
											stopType === true ?
												theme.palette.mode === 'light' ?
													'#fff'
												:	'#333'
											:	type?.color[typeColorMode] || '#999',
										border: `3px solid ${type?.color[typeColorMode] || '#999'}`,
										zIndex: 4,
									}}
								/>
							)}

							{stopType !== null && nextStopType !== null && (
								<Box
									key={`${line}bottom`}
									sx={{
										position: 'absolute',
										left: 6 + j * 30,
										top: '50%',
										width: 4,
										height: 32,
										bgcolor: type?.color[typeColorMode] || '#999',
										zIndex: 3,
									}}
								/>
							)}
						</>
					);
				})}
			</Box>
			<Stack direction='row' justifyContent='space-between' sx={{ flex: 1, minWidth: 0, width: '100%' }} maxWidth>
				<Stack direction='column' sx={{ flex: 1, minWidth: 0, width: '100%' }}>
					<Box
						onClick={() => linkTo(station.id, line.name)}
						sx={{
							cursor: 'pointer',
							display: 'flex',
							alignItems: 'center',
							width: 'fit-content',
						}}
					>
						<Typography
							variant='body1'
							sx={{
								textAlign: 'left',
								whiteSpace: 'nowrap',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
							}}
						>
							{stationData[station.id].name}
						</Typography>
					</Box>
					{stationData[station.id].routes.filter((route) => route !== line.id).length > 0 && (
						<Stack direction='row' sx={{ mt: 0, alignItems: 'center' }}>
							<Typography
								variant='body2'
								sx={{
									color: 'text.secondary',
									height: '100%',
									display: 'flex',
									alignItems: 'center',
									whiteSpace: 'nowrap',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
								}}
							>
								乗換：
							</Typography>
							<Stack direction='row'>
								{stationData[station.id].routes
									.filter((route) => route !== line.id)
									.map((route) => (
										<Box key={route} size='small' sx={{ ml: 1, cursor: 'pointer' }} onClick={() => onClick(route)}>
											<Typography
												variant='body2'
												sx={{
													color: 'text.secondary',
													height: '100%',
													display: 'flex',
													alignItems: 'center',
													whiteSpace: 'nowrap',
													overflow: 'hidden',
													textOverflow: 'ellipsis',
												}}
											>
												{linesData[route].name}
											</Typography>
										</Box>
									))}
							</Stack>
						</Stack>
					)}
				</Stack>
				<Stack
					sx={{
						color: 'text.secondary',
						height: '100%',
						display: { xs: 'none', md: 'block' },
						my: 'auto',
					}}
				>
					<Typography variant='body2'>{stationData[station.id].kana}</Typography>
				</Stack>
			</Stack>
		</Box>
	);
}

export default RouteStationRow;
