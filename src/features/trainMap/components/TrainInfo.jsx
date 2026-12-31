import { Box, Link, Stack, Typography, useTheme } from '@mui/material';
import { useAtomValue, useSetAtom } from 'jotai';
import React from 'react';
import { settingsAtom } from '../../../atom/atom.js';
import linesData from '../../../data/lines.json';
import routesData from '../../../data/routes.json';
import typesData from '../../../data/types.json';
import { name } from '../../../utils/Station';
import { toTimeString as getTime, toTime } from '../../../utils/Time';
import { getCars } from '../../../utils/Train.js';
import { setSecondAtom, simulationTimeGetterAtom } from '../states/time';
import { easedFraction } from '../trainEasing';

// 線の長さ(px)。通過駅がないときは停車駅どうしを 96、あるときは停車駅と隣の通過駅の間を 48、通過駅どうしの間を 24 にする
const NO_PASS_HEIGHT = 96;
const END_SECTION_HEIGHT = 48;
const PASS_SECTION_HEIGHT = 24;
const DEFAULT_UPDATE_FPS = 60; // TrainMap.jsx と同じ
const FRAME_TOLERANCE_MS = 2; // TrainMap.jsx と同じ
// 列車位置の逆三角形は地図の三角形表示(layers/trains.js)と同じ ./icons/triangle.svg を使う。
// 100×100 の区画が横に種別順、縦に[ライト用, ダーク用]で並ぶ。三角形は上向きなので 180 度回して使う
const ICON_URL = './icons/triangle.svg';
const ICON_CELL_PX = 100;
const ICON_COLUMNS = 13;
const MARKER_SIZE_PX = 28; // 区画 1 つぶんの表示サイズ

/**
 * 停車駅ごとのブロック(停車駅〜次の停車駅。間の通過駅を含む)に分ける。
 * 距離は routes の区間(時刻のある駅どうしの間)の長さを足して求める
 */
function buildBlocks(train, route, showPassStation) {
	const rows = train.stops.map((stop, index) => ({ ...stop, index }));
	// route の添字は「時刻のある駅」の並びに対応する
	let timedCount = 0;
	for (const row of rows) {
		row.timedIndex = row.arr != null || row.dep != null ? timedCount++ : -1;
	}

	const anchors = [];
	rows.forEach((row, i) => {
		// 運転停車は止まるが、旅客の停車駅ではないので、通過駅と同じ扱い(ブロックの区切りにしない)
		if ((row.stopType === 'stop' && !row.operationalStop) || i === 0 || i === rows.length - 1) anchors.push(i);
	});

	const blocks = [];
	for (let a = 0; a < anchors.length - 1; a++) {
		const from = rows[anchors[a]];
		const to = rows[anchors[a + 1]];
		const between = rows.slice(anchors[a] + 1, anchors[a + 1]);
		const passes = showPassStation ? between : [];
		const length =
			from.timedIndex >= 0 && to.timedIndex >= 0 ?
				route
					.slice(from.timedIndex, to.timedIndex)
					.flat()
					.reduce((p, c) => p + c.length, 0)
			:	0;
		const depT = from.dep ?? from.arr;
		const arrT = to.arr ?? to.dep;
		const duration = arrT - depT;

		// 線の長さ(px)
		const sectionCount = passes.length + 1;
		const sectionHeights = Array.from({ length: sectionCount }, (_, j) =>
			sectionCount === 1 ? NO_PASS_HEIGHT
			: j === 0 || j === sectionCount - 1 ? END_SECTION_HEIGHT
			: PASS_SECTION_HEIGHT,
		);
		const totalHeight = sectionHeights.reduce((p, c) => p + c, 0);

		// 列車位置を求めるための、止まる地点(停車駅と運転停車)。y はブロックの先頭からの位置(px)
		const nodes = [{ y: 0, arrT: null, depT }];
		for (const row of between) {
			if (!row.operationalStop) continue;
			const arr = row.arr ?? row.dep;
			const dep = row.dep ?? row.arr;
			const k = passes.indexOf(row);
			const y =
				k >= 0 ?
					sectionHeights.slice(0, k + 1).reduce((p, c) => p + c, 0)
				:	// 通過駅を表示していないときは、時刻に比例した位置
					Math.min(Math.max((arr - depT) / (arrT - depT || 1), 0), 1) * totalHeight;
			nodes.push({ y, arrT: arr, depT: dep });
		}
		nodes.push({ y: totalHeight, arrT, depT: null });

		blocks.push({ from, to, passes, length, duration, depT, arrT, sectionHeights, nodes });
	}
	return { rows, blocks, lastRow: rows[anchors.at(-1)] };
}

/**
 * 現在時刻 sec に対する列車の位置。
 * 停車駅で停まっているときは駅の行、それ以外はブロックと、ブロックの先頭からの位置 y(px)。
 * 運転停車でも停まり、止まる地点の間は実際の列車と同じ加減速で進める。通過駅の位置は考えない
 */
function locateMarker(rows, blocks, lastRow, sec) {
	const t = sec < 10800 ? sec + 86400 : sec;
	// 走行時間帯(始発駅の出発〜終着駅の到着)以外は出さない
	const startT = rows[0].dep ?? rows[0].arr;
	const endT = lastRow.arr ?? lastRow.dep;
	if (t < startT || t > endT) return { row: null, block: null, y: 0 };
	for (let b = 0; b < blocks.length; b++) {
		const { nodes, from } = blocks[b];
		for (let i = 0; i < nodes.length - 1; i++) {
			const node = nodes[i];
			const next = nodes[i + 1];
			if (t < node.depT) {
				return i === 0 ? { row: from.index, block: null, y: 0 } : { row: null, block: b, y: node.y };
			}
			if (t < next.arrT) {
				const span = next.arrT - node.depT;
				// 実際の列車と同じ加減速カーブで進める(trainMapWorker.js と共通)
				const fraction = span > 0 ? Math.min(Math.max(easedFraction(t - node.depT, span), 0), 1) : 0;
				return { row: null, block: b, y: Math.round((node.y + (next.y - node.y) * fraction) * 10) / 10 };
			}
		}
	}
	return { row: lastRow.index, block: null, y: 0 };
}

/** 列車位置。更新頻度は地図の列車表示と同じ updateFramerate */
function useTrainMarker(rows, blocks, lastRow) {
	const getSimulationTime = useAtomValue(simulationTimeGetterAtom);
	const { updateFramerate } = useAtomValue(settingsAtom).map;
	const updateFps = Number(updateFramerate);
	const frameIntervalMs = 1000 / (updateFps > 0 ? updateFps : DEFAULT_UPDATE_FPS);
	const [marker, setMarker] = React.useState(() => locateMarker(rows, blocks, lastRow, getSimulationTime()));

	React.useEffect(() => {
		let id;
		let latestUpdatedAt = 0;
		const tick = (now) => {
			if (now - latestUpdatedAt >= frameIntervalMs - FRAME_TOLERANCE_MS) {
				const next = locateMarker(rows, blocks, lastRow, getSimulationTime());
				setMarker((prev) => (prev.row === next.row && prev.block === next.block && prev.y === next.y ? prev : next));
				latestUpdatedAt = now;
			}
			id = requestAnimationFrame(tick);
		};
		id = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(id);
	}, [rows, blocks, lastRow, getSimulationTime, frameIntervalMs]);

	return marker;
}

function TimeLink({ sec, onSelect, small }) {
	return (
		<Link
			component='button'
			type='button'
			color={small ? 'text.secondary' : 'text.primary'}
			underline='always'
			onClick={() => onSelect(sec)}
			sx={{ textAlign: small ? 'right' : 'left', fontSize: small ? '11px' : undefined, lineHeight: small ? 1.2 : undefined }}
		>
			{getTime(sec)}
		</Link>
	);
}

/** 列車位置を示す逆三角形(区画の中心が三角形の高さのほぼ中央) */
function MarkerTriangle({ icon }) {
	const size = MARKER_SIZE_PX;
	return (
		<Box
			sx={{
				width: `${size}px`,
				height: `${size}px`,
				backgroundImage: `url(${ICON_URL})`,
				backgroundRepeat: 'no-repeat',
				backgroundSize: `${size * ICON_COLUMNS}px ${size * 2}px`,
				backgroundPosition: `${-icon.index * size}px ${-icon.row * size}px`,
				transform: 'rotate(180deg)',
				// 区画の境目に隣の段の縁取りが 1px 未満の線として染み出すので、上下の端を少しだけ切る
				clipPath: 'inset(0.5% 0)',
			}}
		/>
	);
}

/** MarkerTriangle の中心(高さの半分)が (left 50%, top) に来るようにする外枠 */
function MarkerAnchor({ top, icon }) {
	return (
		<Box
			sx={{
				position: 'absolute',
				left: '50%',
				top,
				transform: 'translate(-50%, -50%)',
				zIndex: 2,
				pointerEvents: 'none',
			}}
		>
			<MarkerTriangle icon={icon} />
		</Box>
	);
}

/** 駅の 1 行。高さ 0 で、前後の線の継ぎ目の位置に重ねて表示する */
const StationRow = React.memo(function StationRow({ row, columns, onSelect, hasMarker, markerIcon, isDark }) {
	const isPass = row.stopType !== 'stop' || row.operationalStop;
	return (
		<Box
			sx={{
				display: 'grid',
				gridTemplateColumns: columns,
				columnGap: '6px',
				height: '0px',
				alignContent: 'center',
				// 高さ 0 の行は下の線の区間に重なるので、手前に出してリンクを押せるようにする
				position: 'relative',
				zIndex: 1,
			}}
		>
			<Stack direction='column' sx={{ alignItems: row.operationalStop ? 'flex-end' : 'flex-start' }}>
				{isPass ?
					// 通過駅の時刻は表示しない。運転停車だけ、到着・出発を小さな灰色で出す
					row.operationalStop ?
						<>
							{row.arr != null && <TimeLink sec={row.arr} small onSelect={onSelect} />}
							{row.dep != null && <TimeLink sec={row.dep} small onSelect={onSelect} />}
						</>
					:	null
				:	<>
						{row.arr != null && <TimeLink sec={row.arr} onSelect={onSelect} />}
						{row.dep != null && <TimeLink sec={row.dep} onSelect={onSelect} />}
					</>}
			</Stack>
			<Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
				<Box sx={{ position: 'relative', display: 'flex', zIndex: 1 }}>
					{isPass ?
						<Typography
							component='span'
							sx={{ fontSize: '11px', lineHeight: 1, color: 'text.secondary', bgcolor: 'background.default', px: '1px' }}
						>
							レ
						</Typography>
					:	<Box
							sx={{
								width: '16px',
								aspectRatio: '1/1',
								borderRadius: '100%',
								// ダークモードでは白黒を反転する
								background: isDark ? 'black' : 'white',
								outline: `solid 2px ${isDark ? 'white' : 'black'}`,
							}}
						/>
					}
					{hasMarker && (
						// 停車中は三角形の中心を駅の中心に合わせる
						<MarkerAnchor top='50%' icon={markerIcon} />
					)}
				</Box>
			</Box>
			<Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
				<Typography textAlign='left' sx={isPass ? { fontSize: '11px', color: 'text.secondary', lineHeight: 1.2 } : undefined}>
					{name(row.id)}
				</Typography>
			</Box>
		</Box>
	);
});

/** 所要時間(例: 1時間15分) */
function formatDuration(sec, showSeconds) {
	const t = toTime(sec);
	return `${t.h > 0 ? `${t.h}時間` : ''}${t.m > 0 ? `${t.m}分` : ''}${showSeconds && t.s > 0 ? `${t.s}秒` : ''}`;
}

/** 停車駅から次の停車駅まで(通過駅を含む)。線の色は 1 区間ごとに、走っている路線の色 */
const TrainBlock = React.memo(function TrainBlock({ block, columns, showSeconds, onSelect, markerY, markerOnFrom, markerIcon, isDark }) {
	const { from, to, passes, length, duration, sectionHeights } = block;
	const rowsAfter = [...passes, to];
	const speed = duration > 0 ? ((length / 1000 / duration) * 3600).toFixed(2) : null;

	return (
		<Box>
			<StationRow row={from} columns={columns} onSelect={onSelect} hasMarker={markerOnFrom} markerIcon={markerIcon} isDark={isDark} />
			<Box sx={{ position: 'relative' }}>
				{rowsAfter.map((next, j) => (
					<React.Fragment key={next.index}>
						<Box
							sx={{
								display: 'grid',
								gridTemplateColumns: columns,
								columnGap: '6px',
								height: `${sectionHeights[j]}px`,
							}}
						>
							<Box />
							<Box sx={{ display: 'flex', justifyContent: 'center' }}>
								<Box sx={{ width: '8px', height: '100%', background: linesData[next.lineName]?.color ?? '#999999' }} />
							</Box>
							<Box />
						</Box>
						{j < rowsAfter.length - 1 && (
							<StationRow row={next} columns={columns} onSelect={onSelect} hasMarker={false} markerIcon={markerIcon} isDark={isDark} />
						)}
					</React.Fragment>
				))}

				{/* 所要時間(時刻側)・距離と速度(右端)・列車位置 */}
				<Box
					sx={{
						position: 'absolute',
						inset: 0,
						display: 'grid',
						gridTemplateColumns: columns,
						columnGap: '6px',
						pointerEvents: 'none',
						zIndex: 2, // 駅の行(z-index: 1)より手前に出して、三角形が通過駅の「レ」の背景に隠れないようにする
					}}
				>
					<Box />
					<Box sx={{ position: 'relative' }}>
						{markerY != null && <MarkerAnchor top={`${markerY}px`} icon={markerIcon} />}
					</Box>
					<Box sx={{ position: 'relative' }}>
						<Typography
							sx={{
								position: 'absolute',
								right: '8px',
								top: '50%',
								transform: 'translateY(-50%)',
								lineHeight: 1.3,
								color: 'text.secondary',
								textAlign: 'left',
								whiteSpace: 'nowrap',
							}}
						>
							{(length / 1000).toFixed(2)}km
							<br />
							{duration > 0 ? formatDuration(duration, showSeconds) : ''}
							<br />
							{speed != null ? `${speed}km/h` : ''}
						</Typography>
					</Box>
				</Box>
			</Box>
		</Box>
	);
});

export function TrainInfo({ train }) {
	const theme = useTheme();
	const settings = useAtomValue(settingsAtom);
	const { showSeconds, changeTypeColorInDarkToLight } = settings.general;
	const showPassStation = settings.map?.showPassStation ?? true;
	const setSecond = useSetAtom(setSecondAtom);
	// 時刻をクリックしたら、その時刻へシミュレーション時間を移す
	const onSelect = React.useCallback((sec) => setSecond(sec), [setSecond]);

	const route = routesData.routes[routesData.trains[train.number]];
	const length = route.flat().reduce((p, c) => p + c.length, 0);
	const { rows, blocks, lastRow } = React.useMemo(() => buildBlocks(train, route, showPassStation), [train, route, showPassStation]);
	const marker = useTrainMarker(rows, blocks, lastRow);
	const stops = rows.filter((s) => s.stopType === 'stop' && !s.operationalStop);
	// 地図の三角形表示と同じアイコン。種別は types.json の並び順、行はダークなら下段(layers/trains.js と同じ)
	const isDark = theme.palette.mode === 'dark';
	const typeColorMode = theme.palette.mode === 'dark' && changeTypeColorInDarkToLight ? 'light' : theme.palette.mode;
	const typeIndex = Object.keys(typesData).indexOf(train.type);
	const markerIcon = React.useMemo(() => ({ index: Math.max(typeIndex, 0), row: typeColorMode === 'dark' ? 1 : 0 }), [typeIndex, typeColorMode]);
	const columns = `${showSeconds ? '4' : '3'}rem 24px 1fr`;

	return (
		<Stack>
			<Stack alignItems='flex-start'>
				<Typography>{train.number}</Typography>
				<Typography variant='h6' textAlign='left'>
					{typesData[train.type].name} {name(rows.at(-1).id)}行き
				</Typography>
				<Typography>
					{(length / 1000).toFixed(2)}km {getTime(rows[0].dep)}発 → {getTime(rows.at(-1).arr)}着
				</Typography>
				<Typography>
					{stops.length - 1} / {rows.length - 1}駅停車 {((length / 1000 / (rows.at(-1).arr - rows[0].dep)) * 3600).toFixed(2)}
					km/h {getCars(train.number)}両
				</Typography>
			</Stack>
			<Stack sx={{ paddingBlock: '16px' }}>
				{blocks.map((block, i) => (
					<TrainBlock
						key={block.from.index}
						block={block}
						columns={columns}
						showSeconds={showSeconds}
						onSelect={onSelect}
						markerY={marker.block === i ? marker.y : null}
						markerOnFrom={marker.row === block.from.index}
						markerIcon={markerIcon}
						isDark={isDark}
					/>
				))}
				<StationRow
					row={lastRow}
					columns={columns}
					onSelect={onSelect}
					hasMarker={marker.row === lastRow.index}
					markerIcon={markerIcon}
					isDark={isDark}
				/>
			</Stack>
		</Stack>
	);
}
