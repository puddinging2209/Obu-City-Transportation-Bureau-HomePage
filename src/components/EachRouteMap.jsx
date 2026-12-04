import React from 'react';

import { Box, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useAtomValue } from 'jotai';

import { settingsAtom } from '../atom/atom.js';

import RouteStationRow from './RouteStationRow';

import operationalRoutes from '../data/operationalRoutes.json';
import typesData from '../data/types.json';

function EachRouteMap({ line, onClick, route, stations }) {
	const theme = useTheme();
	const settings = useAtomValue(settingsAtom);

	const [types, setTypes] = React.useState([]);

	const typeColorMode = theme.palette.mode === 'dark' && settings.general.changeTypeColorInDarkToLight ? 'light' : theme.palette.mode;

	React.useEffect(() => {
		if (!line || !route || !stations?.length) {
			setTypes([]);
			return;
		}

		if (operationalRoutes[route.id]?.types) {
			setTypes(
				Object.entries(operationalRoutes[route.id].types)
					.filter(([_, v]) => v)
					.map(([k, _]) => k),
			);
			return;
		}

		const typeCounter = {};
		stations.forEach((station) => {
			Object.entries(station.types).forEach(([type, value]) => {
				if (value !== null) {
					typeCounter[type] = typeCounter[type] ? typeCounter[type] + 1 : 1;
				}
			});
		});

		const availableTypes = Object.keys(typeCounter).filter((type) => typeCounter[type] > 1);
		const orderedTypes = Object.values(typesData)
			.map((t) => t.code)
			.filter((code) => availableTypes.includes(code));
		const filteredTypes = route?.types?.length ? orderedTypes.filter((code) => route.types.includes(code)) : orderedTypes;

		setTypes(filteredTypes);
	}, [route, line, stations]);

	if (!line || !route || !stations?.length) {
		return null;
	}

	return (
		<Stack
			alignItems='center'
			sx={{
				mt: 2,
				px: 1,
				width: '100%',
			}}
		>
			<Box
				sx={{
					position: 'relative',
					width: { xs: '100%', md: '70vw' },
					mx: 'auto',
					borderRadius: 2,
					bgcolor: 'background.paper',
				}}
			>
				<Stack
					alignItems='left'
					direction='row'
					sx={{
						position: 'sticky',
						top: { xs: '56px', sm: '64px' },
						zIndex: 5,
						pl: '8px',
						bgcolor: 'background.paper',
					}}
				>
					{types.map((type) => (
						<Box
							key={type}
							sx={{
								width: 30,
								py: 0.2,
								display: 'flex',
								alignItems: 'flex-end',
							}}
						>
							<Typography
								variant='subtitle1'
								sx={{
									writingMode: 'vertical-rl',
									fontWeight: 'bold',
									color: Object.values(typesData).find((t) => t.code === type)?.color[typeColorMode] || '#999',
								}}
							>
								{Object.values(typesData).find((t) => t.code === type)?.name || type}
							</Typography>
						</Box>
					))}
				</Stack>
				<Box sx={{ position: 'relative', zIndex: 2, minWidth: types.length * 30 + 48 + 160 }} fullWidth>
					{stations.map((station, index) => (
						<RouteStationRow
							key={`${station.name}${index}`}
							line={line}
							index={index}
							stations={stations}
							lines={types}
							onClick={onClick}
							selectedRouteId={route.id}
						/>
					))}
				</Box>
			</Box>
		</Stack>
	);
}

export default EachRouteMap;
