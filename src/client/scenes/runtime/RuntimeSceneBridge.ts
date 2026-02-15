interface SceneLike {
  scene: {
    key: string;
  };
}

interface SceneManagerLike<TScene extends SceneLike> {
  getScenes(active?: boolean): TScene[];
}

export function findSceneByKey<TScene extends SceneLike>(
  sceneManager: SceneManagerLike<TScene>,
  key: string
): TScene | undefined {
  const activeScene = sceneManager.getScenes(true).find((scene) => scene.scene.key === key);
  if (activeScene) {
    return activeScene;
  }

  return sceneManager.getScenes(false).find((scene) => scene.scene.key === key);
}
