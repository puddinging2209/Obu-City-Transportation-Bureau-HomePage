import CloseIcon from '@mui/icons-material/Close';
import { Box, IconButton, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useAtomValue, useSetAtom } from 'jotai';
import React from 'react';
import { bottomSheetContent, clearBottomSheetAtom, isBottomSheetOpenAtom } from '../states/sheet';

// シートの高さ(親の高さに対する割合)
const MIN_RATIO = 0.3;
const MAX_RATIO = 0.9;
const INITIAL_MAX_RATIO = 0.7; // 最初の高さ(中身が少なければ中身に合わせる)
// 余白(16px × 上下)と、タイトルバーと中身の間隔
const CHROME_PX = 16 * 2 + 8;
// 下限の何割まで縮めて離したら閉じるか / 下向きに弾いたときの速さ(px/ms)
const CLOSE_RATIO_OF_MIN = 0.75;
const CLOSE_FLING_SPEED = 0.6;
const DRAG_START_PX = 4;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * iOS のようなボトムシート
 * - タイトルバーを掴むと、いつでも高さを変えられる(30%〜90%)。上に伸ばせるのはタイトルバーを掴んだときだけ
 * - 中身のスクロール位置が一番上のときは、中身を下に引いても高さが縮む(掴んだ時点の高さより伸びることはない)
 * - 下にスワイプして下限より縮めると閉じる
 */
export function BottomSheet() {
	const theme = useTheme();
	const bottomSheet = useAtomValue(bottomSheetContent);
	const isBottomSheetOpen = useAtomValue(isBottomSheetOpenAtom);
	const clearBottomSheet = useSetAtom(clearBottomSheetAtom);
	const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

	const sheetRef = React.useRef(null);
	const headerRef = React.useRef(null);
	const contentRef = React.useRef(null);
	const dragRef = React.useRef(null);
	const [height, setHeight] = React.useState(null); // px。null は中身に合わせる

	// 開いたとき、および中身(コンポーネントや渡す props)が変わったときに、高さを初期状態(中身に合わせた高さ)へ戻す
	React.useLayoutEffect(() => {
		if (!isBottomSheetOpen) return;
		if (sheetRef.current) {
			sheetRef.current.style.height = '';
			sheetRef.current.style.maxHeight = '';
		}
		setHeight(null);
	}, [isBottomSheetOpen, bottomSheet.component, bottomSheet.props]);

	/** 高さの範囲(px)。中身が少なければ、それ以上は広げられない */
	const getMetrics = () => {
		const sheet = sheetRef.current;
		const parentHeight = sheet.offsetParent?.clientHeight ?? window.innerHeight;
		const natural = headerRef.current.offsetHeight + contentRef.current.scrollHeight + CHROME_PX;
		const upper = Math.min(parentHeight * MAX_RATIO, natural);
		const lower = Math.min(parentHeight * MIN_RATIO, upper);
		return { parentHeight, upper, lower };
	};

	// maxFromStart: 掴んだ時点の高さより伸ばせないようにする(中身を掴んだときは上に伸ばさない)
	const startDrag = (y, maxFromStart = false) => {
		const sheet = sheetRef.current;
		const startHeight = sheet.offsetHeight;
		// 上限(max-height)を広げる前に、いまの高さを固定する。
		// 先に広げると、高さが中身に合わせた「auto」のままだと掴んだ瞬間に上限まで伸びてしまう
		sheet.style.height = `${startHeight}px`;
		dragRef.current = {
			metrics: getMetrics(),
			startY: y,
			startHeight,
			maxFromStart,
			lastY: y,
			lastTime: performance.now(),
			speed: 0,
		};
		sheet.style.transition = 'none';
		sheet.style.maxHeight = `${MAX_RATIO * 100}%`; // 初期状態の上限(70%)を超えて広げられるように
	};

	const moveDrag = (y) => {
		const drag = dragRef.current;
		if (!drag) return;
		const now = performance.now();
		const dt = now - drag.lastTime;
		if (dt > 0) drag.speed = 0.6 * drag.speed + 0.4 * ((y - drag.lastY) / dt); // 下向きが正
		drag.lastY = y;
		drag.lastTime = now;
		const cap = drag.maxFromStart ? Math.min(drag.startHeight, drag.metrics.upper) : drag.metrics.upper;
		const next = clamp(drag.startHeight - (y - drag.startY), 0, cap);
		sheetRef.current.style.height = `${next}px`;
	};

	const endDrag = () => {
		const drag = dragRef.current;
		const sheet = sheetRef.current;
		dragRef.current = null;
		if (!drag || !sheet) return;
		sheet.style.transition = '';
		const current = sheet.offsetHeight;
		const { lower, upper } = drag.metrics;
		const shrunk = drag.startHeight - current;
		if (current < lower * CLOSE_RATIO_OF_MIN || (drag.speed > CLOSE_FLING_SPEED && shrunk > 8)) {
			// 閉じるときは、いま見えている高さのままスライドアウトする
			clearBottomSheet();
			return;
		}
		const final = clamp(current, lower, upper);
		sheet.style.height = `${final}px`;
		setHeight(final);
	};

	// 中身の上でのタッチ。ネイティブのスクロールを止める必要があるので、passive でないリスナーで扱う
	const touchState = React.useRef(null);
	const touchHandlers = React.useRef({});
	touchHandlers.current = {
		start: (event) => {
			if (event.touches.length !== 1 || event.target.closest?.('.MuiSlider-root')) {
				touchState.current = null;
				return;
			}
			const touch = event.touches[0];
			touchState.current = { x: touch.clientX, y: touch.clientY, mode: null };
		},
		move: (event) => {
			const state = touchState.current;
			if (!state || event.touches.length !== 1) return;
			const touch = event.touches[0];
			if (state.mode === 'sheet') {
				if (event.cancelable) event.preventDefault();
				moveDrag(touch.clientY);
				return;
			}
			if (state.mode) return; // 'scroll' など。そのジェスチャーの間は中身のスクロールに任せる
			const dx = touch.clientX - state.x;
			const dy = touch.clientY - state.y;
			if (Math.abs(dx) < DRAG_START_PX && Math.abs(dy) < DRAG_START_PX) return;
			if (Math.abs(dx) > Math.abs(dy)) {
				state.mode = 'ignore';
				return;
			}
			const atTop = contentRef.current.scrollTop <= 0;
			// 上へ: 高さは変えず中身をスクロールする(上に伸ばせるのはタイトルバーだけ)
			// 下へ: 中身が一番上なら高さを縮める(そうでなければ中身をスクロール)
			const resize = dy > 0 && atTop;
			if (!resize) {
				state.mode = 'scroll';
				return;
			}
			state.mode = 'sheet';
			startDrag(touch.clientY, true);
			if (event.cancelable) event.preventDefault();
		},
		end: () => {
			const state = touchState.current;
			touchState.current = null;
			if (state?.mode === 'sheet') endDrag();
		},
	};

	React.useEffect(() => {
		const el = contentRef.current;
		if (!el) return;
		const start = (e) => touchHandlers.current.start(e);
		const move = (e) => touchHandlers.current.move(e);
		const end = (e) => touchHandlers.current.end(e);
		el.addEventListener('touchstart', start, { passive: true });
		el.addEventListener('touchmove', move, { passive: false });
		el.addEventListener('touchend', end);
		el.addEventListener('touchcancel', end);
		return () => {
			el.removeEventListener('touchstart', start);
			el.removeEventListener('touchmove', move);
			el.removeEventListener('touchend', end);
			el.removeEventListener('touchcancel', end);
		};
	}, []);

	// タイトルバー(マウス・タッチ共通)
	const onHeaderPointerDown = (event) => {
		if (event.target.closest('button')) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		startDrag(event.clientY);
	};
	const onHeaderPointerMove = (event) => {
		if (dragRef.current) moveDrag(event.clientY);
	};
	const onHeaderPointerUp = () => {
		if (dragRef.current) endDrag();
	};

	return (
		<Stack
			ref={sheetRef}
			sx={{
				position: 'absolute',
				width: isMobile ? 'calc(100% - 16px)' : '350px',
				height: height != null ? `${height}px` : 'auto',
				maxHeight: height != null ? `${MAX_RATIO * 100}%` : `${INITIAL_MAX_RATIO * 100}%`,
				padding: '16px',
				left: '8px',
				bottom: '0px',
				borderRadius: '12px 12px 0px 0px',
				bgcolor: theme.palette.background.default,
				zIndex: 1051,
				translate: isBottomSheetOpen ? '0% 0%' : '0% 100%',
				transition: 'translate .2s',
				boxSizing: 'border-box',
			}}
			spacing={1}
		>
			<Box
				ref={headerRef}
				onPointerDown={onHeaderPointerDown}
				onPointerMove={onHeaderPointerMove}
				onPointerUp={onHeaderPointerUp}
				onPointerCancel={onHeaderPointerUp}
				sx={{ touchAction: 'none', cursor: 'grab', userSelect: 'none', flexShrink: 0 }}
			>
				{/* つかむ場所を示すバー */}
				<Box sx={{ width: '36px', height: '4px', borderRadius: '2px', bgcolor: 'action.disabled', mx: 'auto', mb: 0.5, mt: -0.5 }} />
				<Stack direction='row' justifyContent='space-between' alignItems='center'>
					<Typography>{bottomSheet.title}</Typography>
					<IconButton size='small' onClick={clearBottomSheet}>
						<CloseIcon></CloseIcon>
					</IconButton>
				</Stack>
			</Box>
			<Box
				ref={contentRef}
				sx={{
					flex: '1 1 auto',
					minHeight: 0,
					overflowX: 'hidden',
					overflowY: 'auto',
					overscrollBehavior: 'contain',
				}}
			>
				{isBottomSheetOpen ?
					<bottomSheet.component {...bottomSheet.props}></bottomSheet.component>
				:	<></>}
			</Box>
		</Stack>
	);
}
