const MANIFEST_KEY = 'oud-manifest';
let oudManifest = null;

const BASE = import.meta.env.BASE_URL;

async function fetchJson(url, allowMissing = false) {
	let res;
	try {
		res = await fetch(url);
	} catch (cause) {
		throw new Error(`Network request failed while loading "${url}".`, { cause });
	}

	if (!res.ok) {
		if (allowMissing) return false;
		throw new Error(`Failed to load "${url}" (HTTP ${res.status} ${res.statusText}).`);
	}

	return res.json();
}

/**
 * manifest を一度だけ読み込む
 * @return {Promise<Object|false>} manifestオブジェクト、またはdev環境ではfalse
 */
async function loadManifest() {
	if (oudManifest !== null) return oudManifest;

	// cache: 'no-store' を削除（キャッシュ制御は SW 側に任せる）
	oudManifest = await fetchJson(`${BASE}oud/manifest.json`, true);
	return oudManifest;
}

/**
 * ダイヤグラムを取得
 * @param {string} code 路線コード
 * @return {Promise<Object>} ダイヤグラムオブジェクト
 */
export async function fetchOud(code) {
	const manifest = await loadManifest();

	if (manifest && manifest.files?.[code]) {
		const hash = manifest.files[code].hash;
		// ./ ではなく ${BASE} を使用して URL 崩れを防ぐ
		return fetchJson(`${BASE}oud/${code}.json?h=${hash}`);
	}

	// dev fallback
	return fetchJson(`${BASE}oud/${code}.json`);
}
