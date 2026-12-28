import {createContext, useContext} from 'react';
import {AbsoluteFill, Sequence, useCurrentFrame} from 'remotion';

const SceneOffset = createContext(0);

/**
 * Mounts a scene for its time range while keeping absolute timeline frames inside it,
 * so scenes can reference word timings from config/timeline.ts directly.
 */
export const Scene: React.FC<{from: number; to: number; name: string; children: React.ReactNode}> = ({
	from,
	to,
	name,
	children,
}) => {
	return (
		<Sequence from={from} durationInFrames={Math.max(1, to - from)} name={name} premountFor={30}>
			<SceneOffset.Provider value={from}>
				<AbsoluteFill>{children}</AbsoluteFill>
			</SceneOffset.Provider>
		</Sequence>
	);
};

/** Absolute composition frame, also inside a <Scene>. */
export const useFrame = () => {
	const offset = useContext(SceneOffset);
	return useCurrentFrame() + offset;
};
