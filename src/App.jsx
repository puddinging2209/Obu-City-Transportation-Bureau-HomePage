import React from 'react';

import { Box } from '@mui/material';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';

const Layout = React.lazy(() => import('./components/Layout.jsx'));
const About = React.lazy(() => import('./pages/About.jsx'));
const Home = React.lazy(() => import('./pages/Home.jsx'));
const Log = React.lazy(() => import('./pages/Log.jsx'));
const NewsList = React.lazy(() => import('./pages/Notice.jsx'));
const Position = React.lazy(() => import('./pages/Position.jsx'));
const RouteMap = React.lazy(() => import('./pages/RouteMap.jsx'));
const TimeTable = React.lazy(() => import('./pages/TimeTable.jsx'));
const Transfer = React.lazy(() => import('./pages/Transfer.jsx'));
const Unyo = React.lazy(() => import('./pages/Unyo.jsx'));
const Settings = React.lazy(() => import('./pages/Settings.jsx'));
const TrainMap = React.lazy(() => import('./pages/TrainMap.jsx'));
const PassengerRegulations = React.lazy(() => import('./pages/PassengerRegulations.jsx'));
const StationQuiz = React.lazy(() => import('./pages/StationQuiz.jsx'));

function App() {
	return (
		<Box sx={{ paddingBottom: { xs: '50px', md: '0px' } }}>
			<HashRouter>
				<Routes>
					<Route element={<Layout />}>
						<Route path='/' element={<Navigate to='/home' replace />} />
						<Route path='/home' element={<Home />}></Route>
						<Route path='/routemap' element={<RouteMap />}></Route>
						<Route path='/transfer' element={<Transfer />}></Route>
						<Route path='/timetable' element={<TimeTable />}></Route>
						<Route path='/position' element={<Position />}></Route>
						<Route path='/log' element={<Log />}></Route>
						<Route path='/map' element={<TrainMap />}></Route>
						<Route path='/unyo' element={<Unyo />}></Route>
						<Route path='/news' element={<NewsList />}></Route>
						<Route path='/about' element={<About />}></Route>
						<Route path='/passenger-regulations' element={<PassengerRegulations />}></Route>
						<Route path='/settings' element={<Settings />}></Route>
						<Route path='/station-quiz' element={<StationQuiz />}></Route>
					</Route>
				</Routes>
			</HashRouter>
		</Box>
	);
}

export default App;
