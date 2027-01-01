import lines from '../data/lines.json';
import { id_number, name_number } from './Station.js';
import { adjustTime } from './Time.js';
import { isOutOfService, terminal, typeName } from './Train.js';
import { fetchOud } from './oudFileLoader.js';

let dias = {};

export function resolveRosen(rosen) {
	if (lines?.[rosen]) return lines[rosen].json;

	const found = Object.values(lines).find((l) => l.code === rosen);
	if (found) return found.json;

	return rosen;
}

/**
 * ダイヤグラムを読み込む
 * @param {string} rosen
 * @returns {Promise<Object>} ダイヤグラムオブジェクト
 */
export async function dia(rosen) {
	const code = resolveRosen(rosen);

	if (dias[code]) return dias[code];

	const diagram = await fetchOud(code);
	dias[code] = diagram;
	return diagram;
}

function indexofFromStation(diagram, station, rosen, direction) {
	const exceptions = [
		{
			exc: { station: 'obu', direction: { line: 'ol', id: 'ebt' } },
			return: 12,
		},
		{
			exc: { station: 'hdk', direction: { line: 'kl', id: 'kra' } },
			return: 17,
		},
		{
			exc: { station: 'shg', direction: { line: 'mt', id: 'tsg' } },
			return: 0,
		},
		{
			exc: {
				station: 'dtc',
				direction: { line: 'ftm', id: 'odn' },
			},
			return: 8,
		},
		{
			exc: { station: 'nrm', direction: { line: 'nrm', id: 'kso' } },
			return: 1,
		},
		{
			exc: { station: 'kso', direction: { line: 'nrm', id: 'nrm' } },
			return: 0,
		},
		{
			exc: { station: 'ebt', direction: { line: 'omn', id: 'obm' } },
			return: 0,
		},
		{
			exc: { station: 'okw', direction: { line: 'hd', id: 'obu' } },
			return: 17,
		},
		{
			exc: { station: 'okw', direction: { line: 'hds', id: 'sis' } },
			return: 17,
		},
		{
			exc: {
				station: 'tmo',
				direction: { line: 'tr', id: 'wng' },
			},
			return: 0,
		},
		{
			exc: { station: 'sos', direction: { line: 'sos', id: 'ngn' } },
			return: 10,
		},
		{
			exc: { station: 'ngn', direction: { line: 'sos', id: 'sos' } },
			return: 9,
		},
		{
			exc: { station: 'ngn', direction: { line: 'tz', id: 'ars' } },
			return: 9,
		},
	];

	const exception = exceptions.find((exc) => JSON.stringify(exc.exc) == JSON.stringify({ station, direction }));
	if (exception) {
		return exception.return;
	}

	return diagram.railway.stations.findIndex((sta) => sta.name == id_number(station).find((value) => value.includes(rosen)));
}

function codeofToStation(station, direction, rosen) {
	const exceptions = [
		{
			exc: { station: 'ebt', direction: { line: 'ol', id: 'obu' } },
			return: 'OL01a',
		},
		{
			exc: { station: 'omn', direction: { line: 'ol', id: 'obu' } },
			return: 'OL01a',
		},
		{
			exc: {
				station: 'akr',
				direction: { line: 'hds', id: 'okw' },
			},
			return: 'HD17a',
		},
		{
			exc: { station: 'smy', direction: { line: 'hds', id: 'okw' } },
			return: 'HD17a',
		},
		{
			exc: { station: 'sis', direction: { line: 'hds', id: 'okw' } },
			return: 'HD17a',
		},
		{
			exc: { station: 'kso', direction: { line: 'nrm', id: 'nrm' } },
			return: 'GK04a',
		},
		{
			exc: { station: 'nrm', direction: { line: 'nrm', id: 'kso' } },
			return: 'OD14a',
		},
		{
			exc: { station: 'obm', direction: { line: 'omn', id: 'ebt' } },
			return: 'OL11a',
		},
		{
			exc: { station: 'sos', direction: { line: 'sos', id: 'ngn' } },
			return: 'TZ10a',
		},
	];

	const exception = exceptions.find((exc) => JSON.stringify(exc.exc) == JSON.stringify({ station, direction }));
	if (exception) {
		return exception.return;
	}

	return name_number(direction.id.split('・')[0]).find((value) => value.includes(rosen));
}

function mergeMultilayerTrain(deps) {
	let result = [];
	for (let i = 0; i < deps.length; i++) {
		const dep = deps[i];
		if (
			i < deps.length - 1 &&
			Math.abs(Number(deps[i].train.number) - Number(deps[i + 1].train.number)) === 100 &&
			deps[i].time === deps[i + 1].time
		) {
			if (deps[i].terminal !== deps[i + 1].terminal)
				result.push({
					...dep,
					terminal: `${dep.terminal}・${deps[i + 1].terminal}`,
					multilayer: true,
					train: [dep.train, deps[i + 1].train],
				});
			else
				result.push({
					...dep,
					multilayer: false,
					train: dep.train,
					train2: deps[i + 1].train,
				});
		} else if (i > 0 && Math.abs(Number(deps[i - 1].train.number) - Number(deps[i].train.number)) === 100 && deps[i - 1].time === deps[i].time) {
			continue;
		} else result.push(dep);
	}
	return result;
}

/**
 * 駅と方向から発車案内を取得
 * 	@param {string} station 駅id
 * 	@param {{line: string, id: string}} direction 方向
 */
async function getDeparture(station, direction, showOutOfServices = false) {
	const diagram = await dia(lines[direction.line].json);
	const rosen = lines[direction.line].code;
	const stationIndex = indexofFromStation(diagram, station, rosen, direction);
	const toCode = codeofToStation(station, direction, rosen);
	const numofStations = diagram.railway.stations.length;
	const d = stationIndex < diagram.railway.stations.findIndex((sta) => sta.name == toCode) ? 0 : 1;
	let departures = diagram.railway.diagrams[0].trains[d].filter(
		(tra) =>
			tra.timetable._data[d === 0 ? stationIndex : numofStations - 1 - stationIndex]?.stopType === 1 &&
			tra.timetable._data[d === 0 ? stationIndex : numofStations - 1 - stationIndex]?.departure !== undefined &&
			tra.timetable._data[d === 0 ? stationIndex + 1 : numofStations - stationIndex] &&
			(showOutOfServices || !isOutOfService(typeName(tra, diagram, station))),
	);
	if (rosen === 'KT') {
		if (direction.line === 'ktr' && station !== 'obu') {
			departures = departures.filter((tra) => tra.timetable._data[9]?.stopType === 1);
		} else if (direction.line === 'kt' && ((station === 'hnt' && d === 0) || (['dtc', 'sos'].includes(station) && d === 1))) {
			departures = departures.filter((tra) => tra.timetable._data[9]?.stopType !== 1);
		}
	} else if (rosen === 'HD') {
		if (direction.line === 'hd' && station === 'obm' && direction.id === 'obu') {
			departures = departures.filter((tra) => tra.timetable._data[d === 0 ? 1 : 28]?.stopType === 1);
		} else if (direction.line === 'omn' && station === 'obm') {
			departures = departures.filter((tra) => tra.timetable._data[d === 0 ? 1 : 28]?.stopType !== 1);
		}
	}
	const result = departures
		.map((tra) => {
			const time = tra.timetable._data[d === 0 ? stationIndex : numofStations - 1 - stationIndex]?.departure;
			return {
				terminal: terminal(tra, diagram),
				typeName: typeName(tra, diagram, station),
				time: adjustTime(time),
				multilayer: false,
				train: tra,
			};
		})
		.sort((a, b) => (a.time !== b.time ? adjustTime(a.time) - adjustTime(b.time) : a.train.number - b.train.number));
	return mergeMultilayerTrain(result);
}
export { getDeparture };
