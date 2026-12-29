import { ButtonBase, Typography } from '@mui/material';
import { useAtomValue, useSetAtom } from 'jotai';
import React from 'react';
import { toTimeString } from '../../../utils/Time';
import { bottomSheetContent, setBottomSheetComponentAtom, setBottomSheetTitleAtom } from '../states/sheet';
import { simulationTimeGetterAtom, timeAtom } from '../states/time';
import { TimeControl } from './TimeControl';

const UPDATE_INTERVAL_MS = 100;

/** 地図の中央上に出す、現在時刻と進行速度の簡易表示。押すと時間操作を開く。時間操作を開いている間は出さない */
export function TimeIndicator() {
	const getSimulationTime = useAtomValue(simulationTimeGetterAtom);
	const timeState = useAtomValue(timeAtom);
	const sheet = useAtomValue(bottomSheetContent);
	const setBottomSheetContent = useSetAtom(setBottomSheetComponentAtom);
	const setBottomSheetTitle = useSetAtom(setBottomSheetTitleAtom);
	const [text, setText] = React.useState('');

	React.useEffect(() => {
		const update = () => setText(toTimeString(Math.floor(getSimulationTime())));
		update();
		const id = setInterval(update, UPDATE_INTERVAL_MS);
		return () => clearInterval(id);
	}, [getSimulationTime]);

	if (sheet.component === TimeControl) return null;

	return (
		<ButtonBase
			onClick={() => {
				setBottomSheetContent(TimeControl);
				setBottomSheetTitle('時間操作');
			}}
			sx={{
				position: 'absolute',
				top: '8px',
				left: '50%',
				transform: 'translateX(-50%)',
				display: 'flex',
				alignItems: 'baseline',
				gap: '8px',
				px: 1.5,
				py: 0.25,
				borderRadius: '16px',
				bgcolor: 'background.default',
				opacity: 0.9,
				boxShadow: 1,
				color: 'text.primary',
				zIndex: 1,
				whiteSpace: 'nowrap',
			}}
		>
			<Typography fontFamily='monospace' fontSize='1.1rem'>
				{text}
			</Typography>
			<Typography variant='caption' color='text.secondary'>
				{timeState.paused ? '停止中' : `×${timeState.speedRate}`}
			</Typography>
		</ButtonBase>
	);
}
