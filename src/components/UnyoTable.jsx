import React from 'react';

import { Box, CircularProgress, MenuItem, Select, Stack } from '@mui/material';
import { useAtomValue } from 'jotai';

import { settingsAtom } from '../atom/atom.js';
import { searchTrainInfoByNumber } from '../utils/formatStops.js';

import typesData from '../data/types.json';
import unyoData from '../data/unyo.json';

const keys = Object.keys(unyoData);

export default function UnyoTable() {
	const settings = useAtomValue(settingsAtom);
	const theme = settings.general.theme;
	const [tabValue, setTabValue] = React.useState(0);

	return (
		<>
			<Select value={tabValue} onChange={(e, newValue) => setTabValue(newValue)}>
				{keys.map((key, i) => (
					<MenuItem key={i} value={i}>
						{key}
					</MenuItem>
				))}
			</Select>
			<React.Suspense
				fallback={
					<Box
						sx={{
							display: 'flex',
							justifyContent: 'center',
							alignItems: 'center',
							minHeight: '400px',
						}}
					>
						<CircularProgress />
					</Box>
				}
			>
				{unyoData[keys[tabValue]].map((u) => {
					return (
						<Stack key={u.id} direction='row' gap={1} sx={{ p: 1, borderBottom: '1px solid gray' }}>
							<Box>{u.id}</Box>
							{u.trains.map(async (t) => {
								const train = await searchTrainInfoByNumber(t);
								return (
									<Box
										sx={{
											p: 1,
											height: '2.5rem',
											justifyContent: 'center',
											alignItems: 'center',
											background: typesData[train?.typeName]?.color[theme] ?? 'gray',
											color: theme === 'light' ? 'white' : 'black',
										}}
										key={t}
									>
										{t}
									</Box>
								);
							})}
						</Stack>
					);
				})}
			</React.Suspense>
		</>
	);
}
