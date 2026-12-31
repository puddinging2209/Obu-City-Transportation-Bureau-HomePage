import React from 'react';

import { Box, Chip, Grid, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useAtomValue } from 'jotai';

import OverflowMarquee from './OverflowMarquee.jsx';
import TrainStopsDialog from './TrainStopsDialog.jsx';

import { settingsAtom } from '../atom/atom.js';
import { label } from '../utils/Station.js';
import { toTimeString } from '../utils/Time.js';
import { getCars } from '../utils/Train.js';

import types from '../data/types.json';

function DepartureRow({ dep, needId = false, station }) {
	const theme = useTheme();

	const [isShowDialog, setIsShowDialog] = React.useState(false);
	const showSeconds = useAtomValue(settingsAtom).general.showSeconds;
	const typeColorMode =
		theme.palette.mode === 'dark' && useAtomValue(settingsAtom).general.changeTypeColorInDarkToLight ? 'light' : theme.palette.mode;
	const timeWidth = 42 * (!showSeconds ? 1 : 1.4);

	const cars =
		!dep.multilayer ?
			getCars(dep.train.number) + (dep.train2 ? getCars(dep.train2.number) : 0)
		:	dep.train.reduce((acc, t) => acc + getCars(t.number), 0);

	return (
		<>
			<Box
				id={needId ? String(dep.time) : null}
				sx={{
					borderBottom: `1px solid ${theme.palette.divider}`,
					py: '3px',
					cursor: 'pointer',
				}}
				onClick={() => {
					setIsShowDialog(true);
				}}
			>
				<Grid container wrap='nowrap' alignItems='center' columnGap={0.5}>
					{/* 種別 */}
					<Grid sx={{ flex: '0 0 auto' }}>
						<Chip
							label={dep.typeName}
							size='small'
							sx={{
								background: types[dep.typeName].color[typeColorMode],
								color: typeColorMode === 'light' ? '#FFF' : '#000',
								fontSize: '0.75em',
								minWidth: '8.5em',
								px: 0.8,
							}}
						/>
					</Grid>

					{/* 行先 */}
					<Grid
						sx={{
							textAlign: 'center',
							flex: '1 1 auto',
							minWidth: 0,
						}}
					>
						<Box
							sx={{
								overflow: 'hidden',
								whiteSpace: 'nowrap',
							}}
						>
							<OverflowMarquee>{label(dep.terminal)}</OverflowMarquee>
						</Box>
					</Grid>

					{/* 両数 */}
					{dep.train.number !== '' && (
						<Grid
							sx={{
								flex: `0 0 24px`,
								textAlign: 'right',
							}}
						>
							<Typography variant='body2' fontWeight='bold' noWrap>
								{cars}両
							</Typography>
						</Grid>
					)}

					{/* 時刻 */}
					<Grid
						sx={{
							flex: `0 0 ${timeWidth}px`,
							textAlign: 'right',
						}}
					>
						<Typography variant='body2' fontWeight='bold'>
							{toTimeString(dep.time)}
						</Typography>
					</Grid>
				</Grid>
			</Box>

			<TrainStopsDialog dep={dep} isShowDialog={isShowDialog} onClose={() => setIsShowDialog(false)} emphasized={[`${station},${dep.time}`]} />
		</>
	);
}

export default DepartureRow;
