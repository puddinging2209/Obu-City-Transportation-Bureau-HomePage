import SearchIcon from '@mui/icons-material/Search';
import { Autocomplete, Box, InputAdornment, TextField, Typography } from '@mui/material';
import { useAtomValue, useSetAtom } from 'jotai';
import React from 'react';
import { searchSelectTrainAtom, searchTrainOptionsAtom } from '../states/train';

const MAX_OPTIONS = 200;
const collator = new Intl.Collator('ja', { numeric: true });

/** 完全一致 → 前方一致 → 部分一致の順に並べる(同順位は番号を数値順に)。「1」で 1 番が 1xxx に埋もれない */
function filterTrains(options, { inputValue }) {
	const query = inputValue.trim().toLowerCase();
	if (!query) return [];

	const matches = [];
	for (const train of options) {
		const number = String(train.number).toLowerCase();
		const index = number.indexOf(query);
		if (index < 0) continue;
		matches.push({
			train,
			score:
				number === query ? 0
				: index === 0 ? 1
				: 2,
		});
	}
	return matches
		.sort((a, b) => a.score - b.score || collator.compare(String(a.train.number), String(b.train.number)))
		.slice(0, MAX_OPTIONS)
		.map((match) => match.train);
}

/** 秒 → "HH:MM"（翌日にまたがる時刻は 24 時間で折り返す） */
function formatTime(sec) {
	const day = ((Math.floor(sec) % 86400) + 86400) % 86400;
	return `${String(Math.floor(day / 3600)).padStart(2, '0')}:${String(Math.floor((day % 3600) / 60)).padStart(2, '0')}`;
}

/** 列車番号で検索して選択・追従を開始する */
export function TrainSearch() {
	const options = useAtomValue(searchTrainOptionsAtom);
	const selectTrain = useSetAtom(searchSelectTrainAtom);
	const [input, setInput] = React.useState('');

	return (
		<Autocomplete
			options={options}
			autoHighlight
			value={null}
			inputValue={input}
			onInputChange={(_event, value) => setInput(value)}
			onChange={(_event, train) => {
				if (train) selectTrain(train);
			}}
			getOptionLabel={(train) => String(train.number)}
			filterOptions={filterTrains}
			noOptionsText={input.trim() ? '該当する列車がありません' : '列車番号を入力してください'}
			renderOption={(props, train) => (
				<Box component='li' {...props} key={train.number}>
					<Typography>{train.number}</Typography>
					<Typography variant='caption' color='text.secondary' sx={{ ml: 1 }}>
						{train.type} {formatTime(train.startAt)}発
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
				top: { xs: 40, md: 16 },
				right: 48,
				width: { xs: 'calc(100% - 56px)', sm: 320 },
				zIndex: 1,
			}}
		/>
	);
}
