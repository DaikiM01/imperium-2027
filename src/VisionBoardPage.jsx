import React from 'react';
import { BoardView, PhilosophyView } from './Views.jsx';
import { PersonalInspiration } from './PersonalExperience.jsx';

export function VisionBoardPage({ model, open, updateModel, personal }) {
  return <>
    <BoardView model={model} open={open}/>
    <PhilosophyView model={model} updateModel={updateModel}/>
    <PersonalInspiration prefs={personal} model={model} open={open} updateModel={updateModel}/>
  </>;
}
