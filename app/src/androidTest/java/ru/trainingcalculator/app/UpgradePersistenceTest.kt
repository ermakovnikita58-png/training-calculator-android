package ru.trainingcalculator.app

import android.provider.Settings

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class UpgradePersistenceTest {
    private val args get() = InstrumentationRegistry.getArguments()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val marker = "CI upgrade fixture"
    private val device get() = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

    private fun findWeb(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (index in 0 until view.childCount) findWeb(view.getChildAt(index))?.let { return it }
        return null
    }

    private fun js(scenario: ActivityScenario<MainActivity>, code: String): String {
        val done = CountDownLatch(1)
        var result = ""
        scenario.onActivity { activity ->
            requireNotNull(findWeb(activity.window.decorView)).evaluateJavascript(code) { result = it; done.countDown() }
        }
        assertTrue("No WebView reply to ${code.take(96)}", done.await(10, TimeUnit.SECONDS))
        return result
    }

    private fun waitForApp(scenario: ActivityScenario<MainActivity>) {
        val ready = if (args.getString("forgeUpgrade") == "seed")
            "(!!window.ForgePerformance || !!window.ForgeCycles) && typeof state === 'object'"
        else "!!window.ForgeNavigation && !!window.ForgePerformance && !!window.ForgeCycles && typeof state === 'object'"
        repeat(100) {
            if (js(scenario, ready) == "true") return
            Thread.sleep(150)
        }
        error("FORGE did not initialize")
    }

    private fun waitFor(scenario: ActivityScenario<MainActivity>, condition: String) {
        repeat(60) {
            if (js(scenario, condition) == "true") return
            Thread.sleep(150)
        }
        assertEquals(condition, "true", js(scenario, condition))
    }

    private fun click(scenario: ActivityScenario<MainActivity>, selector: String) {
        val node = "document.querySelector(" + JSONObject.quote(selector) + ")"
        waitFor(scenario, "$node?.getClientRects().length > 0 && !$node.disabled && !$node.closest('[inert]')")
        js(scenario, "$node.click()")
    }

    @Suppress("DEPRECATION")
    private fun versionCode() = context.packageManager.getPackageInfo(context.packageName, 0).versionCode

    @Test fun seedPreviousVersion() {
        assumeTrue(args.getString("forgeUpgrade") == "seed")
        assertEquals(args.getString("forgeBaseCode")?.toInt(), versionCode())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForApp(scenario)
            assertEquals("true", js(scenario, """
                (() => {
                    const diary = { ...state, profile: {...state.profile, name: ${JSONObject.quote(marker)}},
                        programs: [{id:'upgrade-program', name:'Upgrade program', days:[
                          {day:'ПН',name:'Замер',focus:'Сила',exercises:['Жим штанги лёжа'],
                           exerciseConfig:{'Жим штанги лёжа':{sets:3,reps:8,weight:35}}}
                        ]}],
                        workouts: [{id:'upgrade-workout', date:'2026-01-01', name:'Upgrade workout', duration:24,
                                    sets:[{exercise:'Жим штанги лёжа',weight:40,reps:8,done:true}]}],
                        foods: [{id:'upgrade-food', date:'2026-01-01', name:'Upgrade food', grams:100, cal:100, protein:3, carbs:13, fat:4}],
                        weights: [{date:'2026-01-01',weight:74,note:'Проверка обновления'}],
                        n10Recipes: [{id:'upgrade-recipe', name:'Upgrade recipe', items:[]}],
                        customExercises: ['Upgrade custom exercise'],
                        n9UserPhotos: {'Upgrade custom exercise':
                          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/s9sAAAAASUVORK5CYII='},
                        active: {id:'upgrade-draft', name:'Upgrade draft', date:'2026-01-02', start:Date.now(),
                          exercises:[{name:'Upgrade custom exercise', sets:[{weight:22,reps:5,done:true,note:'Draft set'}]}]}
                    };
                    if (window.ForgeCycleModel) {
                      const installedTheme = ${args.getString("forgeBaseCode") == "32"};
                      if (installedTheme) {
                        diary.programs[0].name='Луч';
                        diary.programs[0].days[0].name='Луч';
                        diary.programs.push({id:'upgrade-side',name:'Бок',days:[
                          {day:'ЧТ',name:'Бок',exercises:['Статика на бок в блоке'],
                           exerciseConfig:{'Статика на бок в блоке':{unit:'seconds',seconds:20,weight:15}}}
                        ]});
                      }
                      const cycle = installedTheme
                        ? ForgeCycleModel.createCycle(diary.programs,'2026-12-14','old-cycle','2027-04-16','general')
                        : ForgeCycleModel.createCycle(diary.programs[0],'2026-01-05','old-cycle');
                      const row = cycle.days[0].rows[0];
                      row.selected = true;
                      cycle.status = 'active';
                      cycle.stage = 2;
                      if (installedTheme) {
                        cycle.competition='2027-04-17';
                        cycle.weeks[7].kind=cycle.weeks[15].kind='deload';
                        cycle.weeks[16].kind=cycle.weeks[17].kind='taper';
                        cycle.bases[row.group]={type:'trainingMax',source:'known',date:'2026-12-13',value:25};
                        cycle.weeks[0].loads[row.id]={sets:3,reps:15,percent:55};
                      } else {
                        cycle.bases[row.group] = {type:'fiveRM',source:'known',date:'2026-01-04',value:40};
                        cycle.weeks[0].loads[row.id] = {percent:95};
                      }
                      const first = ForgeCycleModel.sessions(cycle)[0];
                      diary.trainingCycles = [cycle];
                      if (${args.getString("forgeBaseCode") in listOf("33","34","35","36")}) {
                        diary.strength = {...plDefault(), five:{sq:95,be:80,de:120},overrides:{'0:0:sq':62.5}};
                        diary.plans = structuredClone(state.plans);
                        diary.plans[0] = structuredClone(diary.programs[0].days[0]);
                        const draft=ForgeCycleModel.createCycle(diary.programs[0],'2026-12-14','legacy-draft');
                        draft.name='Сила и выносливость';
                        draft.stage=2;
                        diary.trainingCycles.push(draft);
                      }
                      if (installedTheme) diary.workouts[0].date = first.date;
                      diary.workouts[0].trainingCycle = ForgeCycleModel.snapshot(cycle,first);
                      diary.workouts[0].sets[0].cycleRowId = row.id;
                    }
                    const snapshot = JSON.stringify(diary);
                    if (typeof forgeCommitDiary === 'function') forgeCommitDiary(diary);
                    else localStorage.setItem('forge_v2', snapshot);
                    localStorage.setItem('forge-ci-upgrade', snapshot);
                    return localStorage.getItem('forge_v2') === snapshot;
                })()
            """.trimIndent()))
            // WebView flushes DOM storage asynchronously, including on the API 33 baseline.
            // Verify that the reference and the diary survive a new WebView before upgrade.
            Thread.sleep(1500)
            scenario.recreate()
            waitForApp(scenario)
            waitFor(scenario, "JSON.parse(localStorage.getItem('forge-ci-upgrade'))?.profile?.name===JSON.parse(localStorage.getItem('forge_v2'))?.profile?.name && !!localStorage.getItem('forge-ci-upgrade')")
            if (js(scenario, "!!window.AndroidBridge?.checkpoint") == "true") {
                js(scenario, "AndroidBridge.checkpoint(localStorage.getItem('forge_v2'));true")
                waitFor(scenario, "document.querySelector('#toast')?.textContent === 'Копия сохранена на устройстве'")
            }
        }
    }

    @Test fun verifyCandidateVersion() {
        assumeTrue(args.getString("forgeUpgrade") == "verify")
        assertEquals(BuildConfig.VERSION_CODE, versionCode())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForApp(scenario)
            assertEquals("Diary sections changed during update", "[]", js(scenario, """
                (() => {
                    const previous = JSON.parse(localStorage.getItem('forge-ci-upgrade'));
                    const current = JSON.parse(localStorage.getItem('forge_v2'));
                    if (!previous || !current) return [previous ? 'missing diary' : 'missing seed reference'];
                    if (current.profile?.name !== ${JSONObject.quote(marker)}) return ['profile marker'];
                    const extra=previous.trainingCycles?.some(c=>c.id==='legacy-draft')?['strength','plans']:[];
                    return [...extra,'profile','programs','workouts','foods','weights','n10Recipes','trainingCycles','customExercises','n9UserPhotos','active']
                        .filter(key => JSON.stringify(current[key]) !== JSON.stringify(previous[key]));
                })()
            """.trimIndent()))
            scenario.recreate()
            waitForApp(scenario)
            assertEquals(JSONObject.quote(marker), js(scenario, "state.profile.name"))
            assertEquals("22", js(scenario, "state.active.exercises[0].sets[0].weight"))
            if (js(scenario,"state.trainingCycles.length > 0") == "true") {
                val plannedWeight = if (args.getString("forgeBaseCode") == "32") "15" else "37.5"
                assertEquals(plannedWeight, js(scenario, "state.workouts[0].trainingCycle.rows[0].weight"))
                assertEquals("true", js(scenario, "ForgeCycleModel.validCycle(state.trainingCycles[0])"))
                if (js(scenario, "ForgeCycles.isOpen() && !!document.querySelector('.cb-overview-hero')") == "true") {
                    device.executeShellCommand("input keyevent KEYCODE_BACK")
                    waitFor(scenario, "!ForgeCycles.isOpen()")
                }
                if (args.getString("forgeBaseCode") in listOf("33","34","35","36")) {
                    js(scenario, "showPage('plan')")
                    click(scenario, "#plan .fp-tools button")
                    waitFor(scenario, "document.querySelectorAll('#cycles [data-fc=strength]').length===4")
                    click(scenario, "#cycles [data-cycle=legacy-draft]")
                    waitFor(scenario, "!!document.querySelector('#fc-body .fh-weeks') && !document.querySelector('#fc-body [name=week]')")
                    click(scenario, "#forge-cycle [data-fc=close]")
                    click(scenario, "#cycles [data-fc=strength]")
                    click(scenario, "#fc-footer [data-fc=maxima]")
                    waitFor(scenario, "document.querySelector('#fc-body [name=fivesq]')?.value==='95'")
                    device.executeShellCommand("input keyevent KEYCODE_BACK")
                    waitFor(scenario, "document.querySelectorAll('#fc-body .fh-weeks button').length===10")
                    device.executeShellCommand("input keyevent KEYCODE_BACK")
                    waitFor(scenario, "!ForgeCycles.isOpen() && ForgeNavigation.inspect().current==='cycles'")
                }
                js(scenario, "showPage('progress')")
                click(scenario, "#progress [data-fc=journal]")
                waitFor(scenario, "document.querySelector('#fc-heading').textContent==='План и факт'")
                device.executeShellCommand("input keyevent KEYCODE_BACK")
                waitFor(scenario, "!ForgeCycles.isOpen()")
            }
        }
    }

    @Test fun verifyCycleAfterUpgrade() {
        assumeTrue(args.getString("forgeUpgrade") == "cycles")
        assertEquals(BuildConfig.VERSION_CODE, versionCode())
        assertEquals(1, Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0))
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForApp(scenario)
            if (js(scenario, "ForgeCycles.isOpen() && !!document.querySelector('.cb-overview-hero')") == "true") {
                device.executeShellCommand("input keyevent KEYCODE_BACK")
                waitFor(scenario, "!ForgeCycles.isOpen()")
            }
            js(scenario, "forgeCommitDiary({...state,active:null});true")
            js(scenario, "showPage('plan')")
            click(scenario, "#plan [data-fc=template][data-index='0']")
            click(scenario, "#forge-cycle [data-fc=template-save]")
            click(scenario, "#n8-program [data-fc=open]")
            click(scenario, "#forge-cycle [data-fc=browse]")
            click(scenario, "#forge-cycle .gs-more summary")
            click(scenario, "#forge-cycle [data-fc=preset][data-id=general]")
            click(scenario, "#forge-cycle [data-cb=forward]")
            click(scenario, "#forge-cycle [name=program-v2][value='upgrade-program']")
            waitFor(scenario, "document.querySelectorAll('#fc-body [name=program-v2]:checked').length===2")
            js(scenario, """
                [...document.querySelectorAll('#forge-cycle .fc-choice input[data-select]')].find(input =>
                  input.closest('label').textContent.includes('Статическое удержание на луч')).click()
            """.trimIndent())
            click(scenario, "#forge-cycle [data-fc=base-open]")
            js(scenario, """
                for (const [name,value] of [['weight','20'],['seconds','20']]) {
                  const input = document.querySelector('.fc-base-form [name='+name+']');
                  input.value = value;
                  input.dispatchEvent(new Event('input',{bubbles:true}));
                }
            """.trimIndent())
            click(scenario, "#forge-cycle [data-fc=base-save]")
            click(scenario, "#forge-cycle [data-cb=forward]")
            scenario.recreate()
            waitForApp(scenario)
            waitFor(scenario, "document.querySelector('#forge-cycle')?.open && document.querySelectorAll('.cb-week').length>0")
            click(scenario, "#forge-cycle [data-cb=forward]")
            // JS confirm() blocks the WebView callback. Release the test thread
            // before the dialog appears so UiAutomator can accept the real prompt.
            waitFor(scenario, "document.querySelector('#fc-footer [data-cb=launch]')?.getClientRects().length > 0")
            js(scenario, "setTimeout(()=>document.querySelector('#fc-footer [data-cb=launch]').click(),100);true")
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")), 8_000)).click()
            waitFor(scenario, "state.trainingCycles[0].programs.length===2 && state.trainingCycles[0].status==='active'")
            click(scenario, "#forge-cycle [data-fc=pick-week][data-index='0']")
            val session = js(scenario, """
                ForgeCycleModel.sessions(state.trainingCycles[0]).find(item =>
                  item.week===0 && item.day.rows.some(row=>row.unit==='seconds')).key
            """.trimIndent()).trim('"')
            click(scenario, "#forge-cycle .fc-card [data-fc=session-start][data-session='$session']")
            waitFor(scenario, "state.active?.trainingCycle?.dayName === 'Луч'")
            js(scenario, "n8ChooseExercise(state.active.exercises.findIndex(exercise=>exercise.unit==='seconds'))")
            waitFor(scenario, "document.querySelector('#workout input[aria-label=\"Секунды подхода 1\"]')?.value === '20'")
            js(scenario, """
                (() => {
                  const field = document.querySelector('#workout input[aria-label="Секунды подхода 1"]');
                  field.value = '23';
                  field.dispatchEvent(new Event('change', {bubbles:true}));
                })()
            """.trimIndent())
            click(scenario, "#workout .n8-setgrid [aria-label='Записать подход 1']")
            scenario.recreate()
            waitForApp(scenario)
            waitFor(scenario, "state.active?.exercises.some(exercise=>exercise.unit==='seconds' && exercise.sets[0].done && exercise.sets[0].seconds===23) && state.active.cycleRestUntil>Date.now()")
            js(scenario, "showPage('workout');setTimeout(()=>n8FinishWorkout(),100);true")
            click(scenario, "#forgeReview .wr-method > details:first-child > summary")
            waitFor(scenario, "document.querySelector('#wrTotals')?.innerText.includes('Удержания, с') === true")
            click(scenario, "#forgeReviewSave")
            waitFor(scenario, """
                state.active === null && document.querySelector('#forge-cycle').open &&
                state.workouts[0].trainingCycle.rows.some(row=>row.unit==='seconds' && row.seconds===20) &&
                state.workouts[0].sets.some(set=>set.unit==='seconds' && set.seconds===23) &&
                (() => {
                  const old = JSON.parse(localStorage.getItem('forge-ci-upgrade'));
                  return JSON.stringify(state.workouts[1]) === JSON.stringify(old.workouts[0]) &&
                    ['foods','weights','n10Recipes'].every(key=>JSON.stringify(state[key])===JSON.stringify(old[key])) &&
                    JSON.stringify(state.programs.find(program=>program.id==='upgrade-program'))===JSON.stringify(old.programs[0]);
                })()
            """.trimIndent())
            scenario.recreate()
            waitForApp(scenario)
            js(scenario, "ForgeCycles.close();showPage('progress');true")
            click(scenario, "#progress [data-fc=journal]")
            waitFor(scenario, "document.querySelector('#fc-body').innerText.includes('23 с')")
        }
    }

    @Test fun decemberAudit() {
        val stage = args.getString("forgeUpgrade").orEmpty()
        assumeTrue(stage.startsWith("audit-"))
        val previous = stage in listOf("audit-seed", "audit-empty")
        assertEquals(if (previous) 38 else BuildConfig.VERSION_CODE, versionCode())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForApp(scenario)
            when (stage) {
                "audit-empty", "audit-empty-upgrade", "audit-clean" -> {
                    waitFor(scenario, "!state.workouts.length && !state.programs.length && !state.trainingCycles.length && !state.active")
                    if (!previous) {
                        val clean = stage == "audit-clean"
                        assertEquals(clean.toString(), js(scenario, "!!document.querySelector('#home [data-program-wizard=beginner]')"))
                        if (clean) waitFor(scenario, "state.plans.every(day=>!day.exercises.length)")
                    }
                }
                "audit-seed" -> {
                    val source = InstrumentationRegistry.getInstrumentation().context.assets
                        .open("audit-seed.js").bufferedReader().use { it.readText() }
                    assertEquals("true", js(scenario, source))
                    waitFor(scenario, "ForgeScreenLayout.saved")
                    Thread.sleep(1500)
                }
                "audit-verify" -> {
                    assertEquals("[]", js(scenario, "Object.entries(JSON.parse(localStorage['qa-before'])).filter(([k,v])=>localStorage[k]!==v).map(([k])=>k)"))
                    waitFor(scenario, "ForgeScreenLayout.visible('home').map(item=>item.id).join(',')==='weight,food,quick,rhythm'")
                    waitFor(scenario, """
                        (()=>{
                          const c=state.trainingCycles.find(item=>item.id==='qa-cycle');
                          const weight=week=>ForgeCycleModel.plannedLoad(c,week,c.days[0].rows[0]).weight;
                          return c.status==='active' && c.name==='Луч + Бок' && weight(0)===30 &&
                              weight(2)===27.5 && weight(4)===null;
                        })()
                    """.trimIndent())
                    js(scenario, "showPage('cycles')")
                    click(scenario, "#cycles [data-cycle=qa-cycle]")
                    click(scenario, "#fc-body [data-fc=pick-week][data-index='3']")
                    waitFor(scenario, "document.querySelector('#fc-body [data-fc=pick-week][aria-pressed=true]')?.innerText.includes('65%') === true")
                    device.executeShellCommand("input keyevent KEYCODE_BACK")
                    waitFor(scenario, "!ForgeCycles.isOpen() && ForgeNavigation.inspect().current==='cycles'")
                    click(scenario, "#cycles [data-draft=qa-cycle]")
                    waitFor(scenario, "document.querySelector('#fc-body [name=common-percent]')?.value==='72' && JSON.parse(localStorage.forge_cycle_builder_v2).weekIndex===3")
                    js(scenario, "ForgeCycles.close();showPage('workout')")
                    click(scenario, "#workout [aria-label='Записать подход 1']")
                    waitFor(scenario, "state.active.exercises[0].sets[0].done")
                    Thread.sleep(1500)
                }
                "audit-finish" -> {
                    waitFor(scenario, "state.active?.id==='qa-current' && state.active.exercises[0].sets[0].done && state.active.exercises[0].sets[0].seconds===23")
                    js(scenario, "showPage('workout');n8FinishWorkout();true")
                    click(scenario, "#forgeReviewSave")
                    waitFor(scenario, "state.active===null && state.workouts[0].sets[0].seconds===23")
                    Thread.sleep(1500)
                }
                "audit-history" -> {
                    assertEquals("true", js(scenario, """
                        (()=>{
                          const before=JSON.parse(localStorage['qa-before']);
                          const old=JSON.parse(before.forge_v2);
                          const keys=['foods','goals','weights','n10Recipes','mealTemplates','customExercises','n8ExerciseNotes','n9UserPhotos','n8Favorites','programs'];
                          const current=state.workouts.find(w=>w.id===old.active.id);
                          const saved=state.workouts.find(w=>w.id==='qa-done');
                          const set=current?.sets.find(s=>s.cycleRowId===old.active.trainingCycle.rows[0].rowId);
                          return keys.every(k=>JSON.stringify(state[k])===JSON.stringify(old[k])) &&
                            state.active===null && state.workouts.length===2 &&
                            JSON.stringify(saved)===JSON.stringify(old.workouts[0]) &&
                            JSON.stringify(current?.trainingCycle)===JSON.stringify(old.active.trainingCycle) &&
                            set?.seconds===23 && set.unit==='seconds' && set.weight===15 &&
                            before.forge_screen_layout_v1===localStorage.forge_screen_layout_v1 &&
                            JSON.parse(localStorage.forge_cycle_builder_v2).weekIndex===3;
                        })()
                    """.trimIndent()))
                    js(scenario, "ForgeCycles.close();showPage('progress')")
                    click(scenario, "#progress [data-fc=journal][data-workout=qa-current]")
                    waitFor(scenario, "['20 с','23 с'].every(value=>document.querySelector('#fc-body').innerText.includes(value))")
                }
                else -> error("Unexpected test stage")
            }
        }
    }
}
