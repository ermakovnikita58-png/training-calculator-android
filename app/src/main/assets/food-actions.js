// Recipes and saved meals are snapshots. Removing one never removes diary rows.
(()=>{
  const A=ForgeActions;
  const list=()=>state.mealTemplates||[];
  function change(index,original,modify){
    if(list()[index]!==original)throw Error('Рацион изменился');
    const meals=list().slice();
    modify(meals);
    forgeCommitDiary({...state,mealTemplates:meals});
    renderMealTemplates();
  }
  function meal(card){
    const i=Number(card.dataset.mealCard),item=list()[i];
    if(!item)return;
    A.menu({title:item.name,subtitle:item.items.map(row=>row.name).join(' · '),actions:[
      {label:'Добавить в дневник',run:()=>applyMealTemplate(i)},
      {label:'Переименовать',run:()=>A.edit({title:'Рацион',label:'Название',value:item.name,
        onSave:name=>change(i,item,meals=>{meals[i]={...item,name}})})},
      {label:'Удалить',danger:true,run:()=>{
        if(!confirm('Удалить рацион? Записи дневника сохранятся.'))return;
        try{change(i,item,meals=>meals.splice(i,1));}catch{toast('Не удалось удалить рацион');}
      }}
    ]});
  }
  A.bind('[data-meal-card]',meal);
  A.bind('[data-recipe-card]',card=>{
    const i=Number(card.dataset.recipeCard),recipe=state.n10Recipes?.[i];
    if(!recipe)return;
    A.menu({title:recipe.name,actions:[
      {label:'Редактировать',icon:'pen',run:()=>n10EditRecipe(i)},
      {label:'Добавить в дневник',run:()=>n10AddRecipe(i)},
      {label:'Удалить рецепт',danger:true,run:()=>n10DeleteRecipe(i)}
    ]});
  });
  document.addEventListener('click',event=>{
    const card=event.target.closest('[data-meal-card],[data-recipe-card]');
    if(!card||event.target.closest('[data-forge-more]'))return;
    if(card.hasAttribute('data-meal-card')){
      if(!event.target.closest('button:not(.meal-preview)'))meal(card);
    }else if(!event.target.closest('button'))n10EditRecipe(Number(card.dataset.recipeCard));
  });
})();
