import {
	Box,
	Divider,
	Link,
	List,
	ListItem,
	ListItemButton,
	ListItemIcon,
	ListItemText,
	Menu,
	MenuItem,
	Stack,
	SwipeableDrawer,
	Typography,
} from '@mui/material';
import { useAtom, useAtomValue } from 'jotai';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import ArticleIcon from '@mui/icons-material/Article';
import HomeIcon from '@mui/icons-material/Home';
import MapIcon from '@mui/icons-material/Map';
import PlaceIcon from '@mui/icons-material/Place';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SettingsIcon from '@mui/icons-material/Settings';
import SportsEsportsIcon from '@mui/icons-material/SportsEsports';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import TrainIcon from '@mui/icons-material/Train';

import HelpOutlineIcon from '@mui/icons-material/HelpOutline';

import { isOpenDrawerAtom, settingsAtom } from '../atom/atom.js';
import { getTitle } from '../utils/getTitles.js';
import giveTitle from '../utils/giveTitle.js';

function Drawer() {
	const navigate = useNavigate();

	const [isOpen, setIsOpen] = useAtom(isOpenDrawerAtom);

	const settings = useAtomValue(settingsAtom);

	const showTitle = settings?.title?.showTitle ?? false;
	const titleId = window.localStorage.getItem('title');
	const [titleName, setTitleName] = useState('');

	useEffect(() => {
		let active = true;
		getTitle(titleId)
			.then((name) => {
				if (active) setTitleName(name ?? 'なし');
			})
			.catch((error) => {
				console.error('Failed to load title name', error);
				if (active) setTitleName('なし');
			});
		return () => {
			active = false;
		};
	}, [titleId]);

	const listItems = [
		{ name: 'ホーム', icon: <HomeIcon />, path: '/home' },
		{ name: '路線図', icon: <MapIcon />, path: '/routemap' },
		{ name: '時刻表', icon: <ScheduleIcon />, path: '/timetable' },
		{ name: '乗換案内', icon: <SwapHorizIcon />, path: '/transfer' },
		{ name: '列車位置', icon: <TrainIcon />, path: '/position' },
	];

	const subListItems = [
		{ name: '駅ログ！', icon: <PlaceIcon />, path: '/log' },
		{ name: '地図', icon: <MapIcon />, path: '/map' },
		{ name: '運用表', icon: <ArticleIcon />, path: '/unyo' },
		{ name: 'お知らせ一覧', icon: <ArticleIcon />, path: '/news' },
		{ name: '旅客営業規則', icon: <ArticleIcon />, path: '/passenger-regulations' },
	];

	const games = [{ name: '駅名言えるかな', icon: <SportsEsportsIcon />, path: '/station-quiz' }];

	const systemItems = [
		{ name: '大府市営地下鉄とは', icon: <HelpOutlineIcon />, path: '/about' },
		{ name: '設定', icon: <SettingsIcon />, path: '/settings' },
	];

	// 環境変数からコミット情報を取得（ローカル環境では undefined になります）
	const commitHash = import.meta.env.VITE_COMMIT_HASH || 'local';

	function handleNavigate(path) {
		navigate(path);
		setIsOpen(false);
	}

	function DrawerMenu() {
		const [menuAnchorEl, setMenuAnchorEl] = useState(null);
		const isMenuOpen = Boolean(menuAnchorEl);
		return (
			<Stack
				direction='column'
				sx={{ width: 250, height: '100%', boxsizing: 'border-box' }}
				onClick={() => setIsOpen(false)}
				onKeyDown={() => setIsOpen(false)}
			>
				<List>
					{listItems.map(({ name, icon, path }) => (
						<ListItem key={name} disablePadding>
							<ListItemButton onClick={() => handleNavigate(path)}>
								<ListItemIcon>{icon}</ListItemIcon>
								<ListItemText primary={name} />
							</ListItemButton>
						</ListItem>
					))}
				</List>
				<Divider />
				<List>
					{subListItems.map(({ name, icon, path }) => (
						<ListItem key={name} disablePadding>
							<ListItemButton onClick={() => handleNavigate(path)}>
								<ListItemIcon>{icon}</ListItemIcon>
								<ListItemText primary={name} />
							</ListItemButton>
						</ListItem>
					))}
					<ListItem disablePadding>
						<ListItemButton
							onClick={(e) => {
								e.stopPropagation();
								setMenuAnchorEl((prev) => (prev ? null : e.currentTarget));
							}}
						>
							<ListItemIcon>
								<SportsEsportsIcon />
							</ListItemIcon>
							<ListItemText primary='ゲーム' />
						</ListItemButton>
					</ListItem>
					<Menu
						anchorEl={menuAnchorEl}
						open={isMenuOpen}
						onClose={() => setMenuAnchorEl(null)}
						anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
					>
						{games.map(({ name, path }) => (
							<MenuItem
								key={name}
								onClick={() => {
									handleNavigate(path);
									setMenuAnchorEl(null);
								}}
							>
								{name}
							</MenuItem>
						))}
					</Menu>
				</List>
				<Divider />
				<List>
					{systemItems.map(({ name, icon, path }) => (
						<ListItem key={name} disablePadding>
							<ListItemButton onClick={() => handleNavigate(path)}>
								<ListItemIcon>{icon}</ListItemIcon>
								<ListItemText primary={name} />
							</ListItemButton>
						</ListItem>
					))}
				</List>
				<Box sx={{ flexGrow: 1 }} />
				<Stack direction='column' gap={1} sx={{ pb: 2 }}>
					{showTitle && (
						<Box
							sx={{ height: 1, ml: 2, color: 'text.primary', cursor: 'pointer' }}
							onClick={() => {
								giveTitle();
								navigate('/settings?tab=2');
							}}
						>
							<Stack direction='column'>
								<Typography variant='subtitle1' fontWeight='bold'>
									現在の称号
								</Typography>
								<Typography variant='body1'>{titleName || 'なし'}</Typography>
							</Stack>
						</Box>
					)}
					<Link
						href='https://github.com/puddinging2209/Obu-City-Transportation-Bureau-HomePage'
						target='_blank'
						rel='noopener noreferrer'
						underline='none'
					>
						<Typography variant='body2' sx={{ mt: 2, ml: 2, color: 'text.secondary' }}>
							{`commit: ${commitHash.slice(0, 7)}`}
						</Typography>
					</Link>
				</Stack>
			</Stack>
		);
	}

	return (
		<SwipeableDrawer anchor={'left'} open={isOpen} onClose={() => setIsOpen(false)} onOpen={() => setIsOpen(true)}>
			<DrawerMenu />
		</SwipeableDrawer>
	);
}

export default Drawer;
