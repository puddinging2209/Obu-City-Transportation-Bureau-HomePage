import React from 'react';

import { Box, Card, CardContent, Checkbox, MenuItem, Select, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useAtom } from 'jotai';
import { parseAsInteger, useQueryState } from 'nuqs';
import { settingsAtom } from '../atom/atom.js';
import { getTitle } from '../utils/getTitles.js';

function Settings() {
	const [settings, setSettings] = useAtom(settingsAtom);

	const [tabValue, setTabValue] = useQueryState('tab', parseAsInteger.withDefault(0));
	const [title, setTitle] = React.useState(window.localStorage.getItem('title') ?? '');
	const [titleIds, _] = React.useState(() => JSON.parse(window.localStorage.getItem('titles') ?? '[]'));
	const [titleNames, setTitleNames] = React.useState({});

	React.useEffect(() => {
		let active = true;
		Promise.all(titleIds.map(async (titleId) => [titleId, await getTitle(titleId)]))
			.then((entries) => {
				if (active) setTitleNames(Object.fromEntries(entries));
			})
			.catch((error) => console.error('Failed to load title names', error));
		return () => {
			active = false;
		};
	}, [titleIds]);

	const theme = useTheme();

	const TabPanel = (props) => {
		const { children, value, index, ...other } = props;

		return (
			<div role='tabpanel' hidden={value !== index} {...other}>
				{value === index && children}
			</div>
		);
	};

	const handleTabChange = (_, newValue) => {
		setTabValue(newValue);
	};

	const handleThemeChange = (_, newTheme) => {
		if (newTheme !== null) {
			setSettings({ ...settings, general: { ...settings.general, theme: newTheme } });
		}
	};

	return (
		<Box sx={{ width: '100%', bgcolor: 'background.paper', p: 3 }}>
			<Typography variant='h4' gutterBottom>
				設定
			</Typography>

			<Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
				<Tabs value={tabValue} onChange={handleTabChange}>
					<Tab label='一般' />
					<Tab label='地図' />
					<Tab label='称号' />
				</Tabs>
			</Box>

			<TabPanel value={tabValue} index={0}>
				<Card sx={{ borderRadius: `0 0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px` }}>
					<CardContent>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							テーマ
							<ToggleButtonGroup size='small' value={settings.general.theme} onChange={handleThemeChange} exclusive>
								<ToggleButton value='light'>ライトモード</ToggleButton>
								<ToggleButton value='dark'>ダークモード</ToggleButton>
								<ToggleButton value='system'>システム設定に従う</ToggleButton>
							</ToggleButtonGroup>
						</Stack>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							ダークモード時に種別色をライトモードの色に変更する
							<Checkbox
								checked={settings.general.changeTypeColorInDarkToLight}
								disabled={settings.general.theme !== 'dark' && settings.general.theme !== 'system'}
								onChange={(e) =>
									setSettings({ ...settings, general: { ...settings.general, changeTypeColorInDarkToLight: e.target.checked } })
								}
							/>
						</Stack>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							時刻に秒を表示する
							<Checkbox
								checked={settings.general.showSeconds}
								onChange={(e) => setSettings({ ...settings, general: { ...settings.general, showSeconds: e.target.checked } })}
							/>
						</Stack>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							回送列車を表示する
							<Checkbox
								checked={settings.general.showOutOfServices}
								onChange={(e) => setSettings({ ...settings, general: { ...settings.general, showOutOfServices: e.target.checked } })}
							/>
						</Stack>
					</CardContent>
				</Card>
			</TabPanel>
			<TabPanel value={tabValue} index={1}>
				<Card sx={{ borderRadius: `0 0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px` }}>
					<CardContent>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							列車のフレームレート
							<ToggleButtonGroup
								size='small'
								value={String(settings.map.updateFramerate)}
								onChange={(e, v) => setSettings({ ...settings, map: { ...settings.map, updateFramerate: Number(v) } })}
								exclusive
							>
								<ToggleButton value='0'>デフォルト</ToggleButton>
								<ToggleButton value='15'>15fps</ToggleButton>
								<ToggleButton value='30'>30fps</ToggleButton>
							</ToggleButtonGroup>
						</Stack>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							3D表示
							<Checkbox
								checked={settings.map.show3d}
								onChange={(e, v) => setSettings({ ...settings, map: { ...settings.map, show3d: e.target.checked } })}
							/>
						</Stack>
						<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
							列車情報に通過駅を表示
							<Checkbox
								checked={settings.map.showPassStation}
								onChange={(e, v) => setSettings({ ...settings, map: { ...settings.map, showPassStation: e.target.checked } })}
							/>
						</Stack>
					</CardContent>
				</Card>
			</TabPanel>
			<TabPanel value={tabValue} index={2}>
				<Card sx={{ borderRadius: `0 0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px` }}>
					<CardContent>
						{titleIds.length > 0 ?
							<>
								<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
									現在の称号を表示する
									<Checkbox
										checked={settings.title.showTitle}
										onChange={(e) => setSettings({ ...settings, title: { ...settings.title, showTitle: e.target.checked } })}
									/>
								</Stack>
								<Stack direction='row' justifyContent='space-between' alignItems='center' nowrap>
									称号の変更
									<Select
										value={title}
										onChange={(e) => {
											setTitle(e.target.value);
											window.localStorage.setItem('title', e.target.value);
										}}
										size='small'
									>
										{titleIds.map((title) => (
											<MenuItem value={title} key={title}>
												{titleNames[title] ?? '読み込み中...'}
											</MenuItem>
										))}
									</Select>
								</Stack>
							</>
						:	<Typography>称号がまだありません</Typography>}
					</CardContent>
				</Card>
			</TabPanel>
		</Box>
	);
}

export default Settings;
