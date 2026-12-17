import DepartureSection from '../components/DepartureSection.jsx';
import NoticeSection from '../components/NoticeSection.jsx';

function Home() {
	return (
		<>
			<div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px' }}>
				<img
					src='/onigiri.svg'
					alt='おにぎり'
					style={{ display: 'block', width: 'min(90vw, 520px)', height: 'auto' }}
				/>
			</div>
			<DepartureSection />
			<NoticeSection />
		</>
	);
}

export default Home;
