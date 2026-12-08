import React from 'react';
import { createRoot } from 'react-dom/client';
import { Entry } from './app/Entry';
import { JudgeReleaseGate } from './app/JudgeReleaseGate';
import { EvaluationWorkspace } from './features/evaluation/EvaluationWorkspace';
import { HostedEvaluationGate } from './features/evaluation/HostedEvaluationGate';
import './shared/styles/base.css';
import './shared/styles/design-system.css';

// A local, synthetic-only harness. Never selects the deployed Forge or Django route.
const evaluationPreview = import.meta.env.DEV && import.meta.env.VITE_SCOPEPROOF_EVALUATION_PREVIEW === 'true' && window.location.pathname === '/evaluation-preview';
// A separate, explicit hosted build. The flag selects a UI, never grants authority.
const hostedEvaluation = !import.meta.env.DEV && import.meta.env.VITE_SCOPEPROOF_HOSTED_EVALUATION === 'true';
const judgeSelected=import.meta.env.VITE_SCOPEPROOF_JUDGE_RELEASE!==undefined;
const judgeBuild=!import.meta.env.DEV&&import.meta.env.VITE_SCOPEPROOF_JUDGE_RELEASE==='judge-v1'&&!hostedEvaluation&&import.meta.env.VITE_STANDALONE_AUTH!=='true'&&import.meta.env.VITE_SCOPEPROOF_NATIVE_QA_ADMIN===undefined&&import.meta.env.VITE_SCOPEPROOF_EVALUATION_PREVIEW!=='true';
createRoot(document.getElementById('root')!).render(<React.StrictMode>{judgeSelected ? (judgeBuild ? <JudgeReleaseGate/> : <main role="alert">Judge evaluation build configuration held.</main>) : hostedEvaluation ? <HostedEvaluationGate/> : evaluationPreview ? <EvaluationWorkspace/> : <Entry/>}</React.StrictMode>);
