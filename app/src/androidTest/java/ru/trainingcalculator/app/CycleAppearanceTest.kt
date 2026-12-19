package ru.trainingcalculator.app

import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CycleAppearanceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val args get() = InstrumentationRegistry.getArguments()
    private val context get() = instrumentation.targetContext
    private val device get() = UiDevice.getInstance(instrumentation)

    private fun findWeb(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (index in 0 until view.childCount) {
            findWeb(view.getChildAt(index))?.let { return it }
        }
        return null
    }

    private fun js(scenario: ActivityScenario<MainActivity>, code: String): String {
        val finished = CountDownLatch(1)
        var value = ""
        scenario.onActivity { activity ->
            requireNotNull(findWeb(activity.window.decorView)).evaluateJavascript(code) {
                value = it
                finished.countDown()
            }
        }
        assertTrue("WebView callback: ${code.take(80)}", finished.await(10, TimeUnit.SECONDS))
        return value
    }

    private fun waitFor(scenario: ActivityScenario<MainActivity>, condition: String) {
        repeat(75) {
            if (js(scenario, "Boolean($condition)") == "true") return
            Thread.sleep(140)
        }
        fail("WebView condition: $condition")
    }

    private fun ready(scenario: ActivityScenario<MainActivity>) {
        waitFor(scenario, "window.ForgeNavigation && window.ForgeCycles && document.readyState==='complete'")
        scenario.onActivity {
            assertEquals(Configuration.UI_MODE_NIGHT_NO, it.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK)
        }
    }

    private fun click(scenario: ActivityScenario<MainActivity>, selector: String) {
        val node = "document.querySelector(${JSONObject.quote(selector)})"
        waitFor(scenario, "$node?.getClientRects().length && !$node.closest('[inert]')")
        js(scenario, "$node.click()")
    }

    private fun tap(scenario: ActivityScenario<MainActivity>, selector: String, edgeFraction: Double = 0.5, hold: Boolean = false) {
        val node = "document.querySelector(${JSONObject.quote(selector)})"
        waitFor(scenario, "$node?.getClientRects().length")
        js(scenario, "$node.scrollIntoView({block:'center',behavior:'instant'})")
        val rectangle = JSONArray(js(scenario, """
            (()=>{const r=$node.getBoundingClientRect();return [r.left+r.width*$edgeFraction,r.top+r.height/2,innerWidth]})()
        """.trimIndent()))
        var x = 0
        var y = 0
        scenario.onActivity { activity ->
            val web = requireNotNull(findWeb(activity.window.decorView))
            val position = IntArray(2)
            web.getLocationOnScreen(position)
            val scale = web.width / rectangle.getDouble(2)
            x = position[0] + (rectangle.getDouble(0) * scale).toInt()
            y = position[1] + (rectangle.getDouble(1) * scale).toInt()
        }
        val performed = if (hold) device.swipe(x,y,x,y,150) else device.click(x,y)
        assertTrue("Tap $selector at $x,$y", performed)
    }

    private fun back() {
        device.executeShellCommand("input keyevent KEYCODE_BACK")
    }

    private fun capture(name: String) {
        val dir = File(context.getExternalFilesDir(null),"cycle-theme").apply { mkdirs() }
        device.waitForIdle(1_500)
        assertTrue(device.takeScreenshot(File(dir,"$name.png")))
    }

    private fun captureWeb(scenario: ActivityScenario<MainActivity>, name: String) {
        // The DOM can already describe the next dialog while the emulator
        // compositor still shows the previous one. Wait for finite transitions
        // before asking WebView to commit the frame.
        waitFor(scenario, """document.fonts.status==='loaded' &&
            !document.getAnimations().some(a=>a.playState==='running' &&
              a.effect?.getComputedTiming().endTime<1500)""")
        val painted = CountDownLatch(1)
        scenario.onActivity { activity ->
            val web = requireNotNull(findWeb(activity.window.decorView))
            web.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                override fun onComplete(requestId: Long) {
                    web.invalidate()
                    web.postOnAnimation {
                        web.postOnAnimation {
                            // UiDevice captures the display, not WebView's buffer.
                            web.postDelayed({ painted.countDown() }, 350)
                        }
                    }
                }
            })
        }
        assertTrue("WebView rendered $name", painted.await(10, TimeUnit.SECONDS))
        capture(name)
    }

    private fun openPrograms(scenario: ActivityScenario<MainActivity>) {
        if (js(scenario,"Boolean(document.querySelector('.tabbar [data-page=plan]'))") == "true") {
            click(scenario, ".tabbar [data-page=plan]")
        } else {
            click(scenario, ".tabbar [data-page=workout]")
            click(scenario, """#workout .forge-sections [data-fp-params='["plan"]']""")
        }
    }

    private fun startFreshBuilder(scenario: ActivityScenario<MainActivity>) {
        js(scenario,"ForgeCycles.close(); localStorage.removeItem('forge_cycle_builder_v2'); showPage('home');true")
        openPrograms(scenario)
        click(scenario,"#plan .fp-tools button")
        click(scenario,"#cycles [data-fc=new]")
        click(scenario,"#forge-cycle [data-fc=scratch]")
    }

    private fun seedClassic(scenario: ActivityScenario<MainActivity>) {
        js(scenario, """
            (() => {
              ForgeCycles.close();
              const program = {id:'theme-classic-program',name:'Проверка календаря',
                days:[{day:'ПН',name:'Понедельник',exercises:['Жим штанги лёжа']}]};
              const cycle = ForgeCycleModel.createCycle(program,'2026-12-14','theme-classic','2027-01-17');
              cycle.status='active';
              cycle.stage=2;
              forgeCommitDiary({...state,active:null,programs:[...state.programs.filter(p=>p.id!==program.id),program],
                trainingCycles:[...state.trainingCycles.filter(c=>c.id!==cycle.id),cycle]});
              renderAll();
              showPage('home');
            })()
        """.trimIndent())
        openPrograms(scenario)
        if (js(scenario,"!!document.querySelector('#plan .fp-tools')") == "true") {
            click(scenario,"#plan .fp-tools button")
            click(scenario,"#cycles [data-fc=open-id][data-cycle=theme-classic]")
            click(scenario,"#forge-cycle [data-cb=edit]")
        } else {
            click(scenario,"#plan [data-fc=open-id][data-cycle=theme-classic]")
            click(scenario,"#fc-body .fc-settings summary")
        }
    }

    private fun setChoice(scenario: ActivityScenario<MainActivity>, name: String, value: String) {
        js(scenario, """
            (()=>{const el=document.querySelector('#forge-cycle [name=$name]');
                  el.value=${JSONObject.quote(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()
        """.trimIndent())
    }

    private fun beforeDialog(scenario: ActivityScenario<MainActivity>, selector: String) {
        tap(scenario,selector,.9)
        assertTrue("Android owns the date picker",
            device.wait(Until.hasObject(By.res("android:id/button1")),7_000))
        assertTrue("Native DatePicker",
            device.hasObject(By.clazz("android.widget.DatePicker")) ||
                device.hasObject(By.res("android:id/datePicker")) ||
                device.hasObject(By.res("android:id/date_picker_header_year")))
    }

    @Test fun baselinePickerAndMenus() {
        assumeTrue(args.getString("forgeCycleTheme") == "before")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            seedClassic(scenario)
            beforeDialog(scenario,"#forge-cycle .fc-settings [name=start]")
            capture("before-classic-calendar")
            back()
            assertTrue(device.wait(Until.gone(By.res("android:id/button1")),6_000))
            click(scenario,"#forge-cycle .fc-header [data-fc=close]")
            click(scenario,"#plan [data-fc=new]")
            beforeDialog(scenario,"#forge-cycle [name=start]")
            capture("before-builder-calendar")
            back()
            assertTrue(device.wait(Until.gone(By.res("android:id/button1")),6_000))
            tap(scenario,"#forge-cycle [name=mode]")
            assertTrue(device.wait(Until.hasObject(By.text("К соревнованиям")),6_000))
            capture("before-select")
            back()
            click(scenario,"#forge-cycle [data-cb=forward]")
            tap(scenario,"#forge-cycle [data-cb=arm]")
            assertTrue(device.wait(Until.hasObject(By.res("android:id/button1")),6_000))
            capture("before-confirm")
            back()
            js(scenario,"ForgeCycles.close();localStorage.removeItem('forge_cycle_builder_v2');true")
        }
    }

    @Test fun appThemeCalendarAndKeyboard() {
        assumeTrue(args.getString("forgeCycleTheme") == "after")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            scenario.onActivity { activity ->
                val web = requireNotNull(findWeb(activity.window.decorView))
                assertEquals(Color.rgb(16, 18, 22),((web.parent as View).background as ColorDrawable).color)
                val appearance = androidx.core.view.WindowCompat.getInsetsController(activity.window,web)
                assertFalse(appearance.isAppearanceLightStatusBars)
                assertFalse(appearance.isAppearanceLightNavigationBars)
            }
            assertEquals("true", js(scenario,"matchMedia('(prefers-color-scheme: dark)').matches"))
            for (page in listOf("home","plan","workout","library","nutrition","progress","profile","account")) {
                js(scenario,"ForgeCycles.close();showPage('$page');true")
                waitFor(scenario,"ForgeNavigation.inspect().current==='$page'")
                val expected = "rgb(16, 18, 22)"
                assertEquals(JSONObject.quote(expected),js(scenario,"getComputedStyle(document.body).backgroundColor"))
            }
            seedClassic(scenario)
            tap(scenario,"#forge-cycle [name=end] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            captureWeb(scenario,"after-classic-calendar")
            val previous = js(scenario,"document.querySelector('#forge-cycle [name=end]').value")
            click(scenario,"#forge-calendar [data-day='2027-01-15']")
            back()
            waitFor(scenario,"!ForgeCalendar.isOpen() && ForgeCycles.isOpen()")
            assertEquals(previous,js(scenario,"document.querySelector('#forge-cycle [name=end]').value"))
            startFreshBuilder(scenario)
            setChoice(scenario,"mode","meet")
            js(scenario,"""
                (()=>{for(const [name,value] of [['start','2026-12-14'],['competition','2027-04-17'],['work','7'],['off','1'],['taper','2']]){
                  const el=document.querySelector('#forge-cycle [name='+name+']');el.value=value;
                  el.dispatchEvent(new Event('input',{bubbles:true}));}})()
            """.trimIndent())
            tap(scenario,"#forge-cycle [name=start] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            captureWeb(scenario,"after-builder-calendar")
            click(scenario,"#forge-calendar [data-calendar=next]")
            click(scenario,"#forge-calendar [data-calendar=previous]")
            click(scenario,"#forge-calendar [data-day='2026-12-15']")
            click(scenario,"#forge-calendar [data-calendar=apply]")
            waitFor(scenario,"!ForgeCalendar.isOpen() && document.querySelector('#forge-cycle [name=start]').value==='2026-12-15'")
            tap(scenario,"#forge-cycle [name=mode]")
            assertTrue(device.wait(Until.hasObject(By.text("Одиночный цикл")),6_000))
            capture("after-select")
            back()
            tap(scenario,"#forge-cycle [name=name]")
            waitFor(scenario,"document.body.classList.contains('forge-keyboard')")
            assertEquals("true",js(scenario,"document.querySelector('#fc-footer').getBoundingClientRect().bottom<=innerHeight+1"))
            captureWeb(scenario,"after-keyboard")
            back()
            waitFor(scenario,"!document.body.classList.contains('forge-keyboard') && ForgeCycles.isOpen()")
            click(scenario,"#forge-cycle [data-cb=forward]")
            click(scenario,"#forge-cycle [name=program-v2]")
            click(scenario,"#forge-cycle [data-cb=forward]")
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===8")
            js(scenario,"document.querySelector('[data-cb=arm]').closest('details').open=true;true")
            tap(scenario,"#forge-cycle [data-cb=arm]")
            assertTrue(device.wait(Until.hasObject(By.res("android:id/button1")),6_000))
            val cancel = By.res("android:id/button2").text(Regex("Отмена", RegexOption.IGNORE_CASE).toPattern())
            assertTrue(device.wait(Until.hasObject(cancel),6_000))
            capture("after-confirm")
            back()
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===8")
            back()
            waitFor(scenario,"document.querySelector('#forge-cycle [name=program-v2]')?.checked")
            back()
            waitFor(scenario,"document.querySelector('#forge-cycle [name=competition]')?.value==='2027-04-17'")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle [data-cb=discard]')")
            click(scenario,"#forge-cycle [data-cb=discard]")
            waitFor(scenario,"!ForgeCycles.isOpen() && !localStorage.getItem('forge_cycle_builder_v2') && !localStorage.getItem('forge_cycle_open_v1')")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"!ForgeCycles.isOpen()")
        }
    }

    @Test fun calendarDismissesWithAndroidGesture() {
        assumeTrue(args.getString("forgeCycleTheme") == "gesture")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            startFreshBuilder(scenario)
            tap(scenario,"#forge-cycle [name=start] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            val y = device.displayHeight / 2
            assertTrue(device.swipe(1,y,(device.displayWidth*.4).toInt(),y,40))
            waitFor(scenario,"!ForgeCalendar.isOpen() && ForgeCycles.isOpen()")
            assertEquals("true",js(scenario,"!!document.querySelector('#forge-cycle [name=start] + button')"))
        }
    }

    @Test fun enlargedCalendarAndWeekGrid() {
        assumeTrue(args.getString("forgeCycleTheme") == "scale")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            waitFor(scenario,"document.documentElement.classList.contains('forge-large-text')")
            startFreshBuilder(scenario)
            click(scenario,"#forge-cycle [name=start] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            captureWeb(scenario,"after-calendar-150")
            back()
            click(scenario,"#forge-cycle [data-cb=forward]")
            click(scenario,"#forge-cycle [name=program-v2]")
            click(scenario,"#forge-cycle [data-cb=forward]")
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===4")
            assertEquals("2",js(scenario,"getComputedStyle(document.querySelector('.cb-week-grid')).gridTemplateColumns.split(' ').length"))
            captureWeb(scenario,"after-weeks-150")
            js(scenario,"ForgeCycles.close();localStorage.removeItem('forge_cycle_builder_v2');true")
        }
    }

    private fun input(scenario: ActivityScenario<MainActivity>, selector: String, value: String) {
        val node = "document.querySelector(${JSONObject.quote(selector)})"
        waitFor(scenario, "$node && !$node.disabled")
        js(scenario, """(()=>{const el=$node; el.value=${JSONObject.quote(value)};
            el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));})()""")
    }

    private fun screen(scenario: ActivityScenario<MainActivity>, label: String, width: Int) {
        val actual = js(scenario, "innerWidth")
        assertEquals("CSS viewport", width.toString(), actual)
        waitFor(scenario, """[document.documentElement,document.querySelector('.page.active'),
            ...document.querySelectorAll('#forge-cycle[open],#forge-cycle[open] #fc-body,.fh-weeks,.fh-blocks,.cb-week-grid')]
            .filter(el=>el?.getClientRects().length).every(el=>el.scrollWidth<=el.clientWidth+1)""")
        waitFor(scenario, """!document.querySelector('#forge-cycle[open] [name=week]') &&
            !/Классический план|План по неделям/.test(document.querySelector('#forge-cycle[open]')?.innerText||'')""")
        captureWeb(scenario,"graphite-$label-$width")
    }

    @Test fun weeklyUpgrade() {
        assumeTrue(args.getString("forgeCycleTheme") in setOf("weekly-after","orange-after"))
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario, """
                (()=>{
                    ForgeCycles.close();
                    const M=ForgeCycleModel, start=M.addDays(today(),7);
                    const programs=[
                        {id:'weekly-a',name:'Луч (тест)',days:[{day:'ПН',name:'Луч',exercises:['Подъём на луч']}]},
                        {id:'weekly-b',name:'Бок (тест)',days:[{day:'ЧТ',name:'Бок',exercises:['Боковое давление']}]}
                    ];
                    const cycle=M.createCycle(programs,start,'weekly-upgrade');
                    cycle.name='Луч + Бок (тест)';cycle.stage=2;cycle.status='active';
                    cycle.days.flatMap(d=>d.rows).forEach((row,i)=>{
                        row.selected=true;
                        cycle.bases[row.group]={value:i?80:40,type:i?'oneRM':'fiveRM',source:'known',date:today()};
                    });
                    cycle.weeks[0].loads[cycle.days[0].rows[0].id]={percent:67,sets:3,reps:9};
                    localStorage.setItem('forge-weekly-workouts-ci',JSON.stringify(state.workouts));
                    forgeCommitDiary({...state,active:null,programs:[...programs,...state.programs],
                         trainingCycles:[cycle,...state.trainingCycles]});
                    showPage('plan');
                })()
            """.trimIndent())
            click(scenario, "#plan .fp-tools button")
            if (args.getString("forgeCycleTheme") == "orange-after") {
                assertEquals("\"#ff8050\"",js(scenario,
                    "getComputedStyle(document.documentElement).getPropertyValue('--fp-primary').trim()"))
            }
            screen(scenario, "weekly-library", 390)
            tap(scenario, "#cycles [data-cycle=weekly-upgrade]", hold = true)
            waitFor(scenario, "ForgeActions.isOpen() && !ForgeCycles.isOpen()")
            capture("weekly-context-menu")
            val y = device.displayHeight / 2
            assertTrue(device.swipe(1,y,(device.displayWidth*.4).toInt(),y,40))
            waitFor(scenario, "!ForgeActions.isOpen() && !ForgeCycles.isOpen()")
            tap(scenario, "#cycles [data-cycle=weekly-upgrade]")
            screen(scenario, "weekly-overview", 390)
            click(scenario, "#fc-body [data-cb=plan]")
            waitFor(scenario, "!!document.querySelector('[data-week-input][name=common-percent]')")
            if (args.getString("forgeCycleTheme") == "orange-after") {
                waitFor(scenario,"document.querySelector('.forge-load-table')?.rows.length===3")
                screen(scenario, "orange-weekly-weights", 390)
            }
            tap(scenario, "#fc-body [name=common-percent]")
            waitFor(scenario,"document.body.classList.contains('forge-keyboard')")
            input(scenario, "#fc-body [name=common-percent]", "60")
            input(scenario, "#fc-body [name=common-sets]", "5")
            input(scenario, "#fc-body [name=common-reps]", "10")
            back()
            waitFor(scenario, "ForgeCycles.isOpen() && !!document.querySelector('[name=common-percent]')")
            capture("weekly-load-editor")
            click(scenario, "#fc-footer [data-cb=forward]")
            tap(scenario, "#fc-footer [data-cb=launch]")
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")),8_000)).click()
            checkWeeklyPlan(scenario)
            screen(scenario, "weekly-saved", 390)
            // WebView flushes DOM storage asynchronously before a cold restart.
            Thread.sleep(1500)
        }
    }

    private fun checkWeeklyPlan(scenario: ActivityScenario<MainActivity>) {
        waitFor(scenario, """
            (()=>{
                const c=state.trainingCycles.find(c=>c.id==='weekly-upgrade');
                if(!c||c.weeks[0].common?.percent!==60)return false;
                const m=c.days.flatMap(d=>d.rows.map(r=>ForgeCycleModel.plannedLoad(c,0,r)));
                return m[0].percent===67 && m[0].sets===3 && m[0].basis.value===40 &&
                    m[1].percent===60 && m[1].sets===5 && m[1].basis.value===80 &&
                    ForgeDiaryStorage.cycleVersions().some(e=>e.cycle.id===c.id && !e.cycle.weeks[0].common) &&
                    JSON.stringify(state.workouts)===localStorage.getItem('forge-weekly-workouts-ci');
            })()
        """.trimIndent())
    }

    @Test fun weeklyAfterRestart() {
        assumeTrue(args.getString("forgeCycleTheme") == "weekly-restart")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            checkWeeklyPlan(scenario)
            screen(scenario, "weekly-after-restart", 390)
        }
    }

    @Suppress("DEPRECATION")
    @Test fun previousHubRoutes() {
        assumeTrue(args.getString("forgeCycleTheme") == "hub-before")
        assertEquals(34,context.packageManager.getPackageInfo(context.packageName,0).versionCode)
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario,"showPage('home')")
            openPrograms(scenario)
            click(scenario,"#plan .fp-tools button")
            click(scenario,"#cycles [data-fc=new]")
            captureWeb(scenario,"before-create")
            click(scenario,"#forge-cycle .cb-advanced summary")
            click(scenario,"#forge-cycle [data-cb=classic]")
            waitFor(scenario,"!!document.querySelector('#forge-cycle [name=preset]')")
            captureWeb(scenario,"before-separate-setup")
            back()
            waitFor(scenario,"!ForgeCycles.isOpen()")
            click(scenario,"#cycles [data-fc=strength]")
            click(scenario,"#forge-cycle [data-fc=weights]")
            waitFor(scenario,"document.querySelector('#fc-body [name=sq]').value==='62.5'")
            captureWeb(scenario,"before-strength-load")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle [data-fc=weights]')")
            back()
            waitFor(scenario,"!ForgeCycles.isOpen()")
            click(scenario,"#cycles [data-cycle=old-cycle]")
            click(scenario,"#forge-cycle [data-cb=plan]")
            waitFor(scenario,"!!document.querySelector('#fc-body [name=classic-row]')")
            captureWeb(scenario,"before-saved-load")
            click(scenario,"#forge-cycle [data-fc=close]")
            // Leave a real 11.7 builder draft at the old third screen (program selection).
            click(scenario,"#cycles [data-fc=new]")
            input(scenario,"#fc-body [name=name]","Черновик конструктора")
            click(scenario,"#forge-cycle [data-cb=forward]")
            input(scenario,"#fc-body [data-week-input][name=percent]","65")
            click(scenario,"#forge-cycle [data-cb=forward]")
            click(scenario,"#fc-body [name=program-v2]")
            click(scenario,"#forge-cycle [data-cb=draft]")
            click(scenario,"#cycles [data-cycle=legacy-draft]")
            waitFor(scenario,"document.querySelector('#fc-heading').textContent==='Сила и выносливость'")
            click(scenario,"#forge-cycle [data-cb=plan]")
            waitFor(scenario,"!!document.querySelector('#fc-body [name=classic-row]')")
            captureWeb(scenario,"before-draft-load")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle .cb-overview-hero')")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"ForgeCycles.isOpen() && !!document.querySelector('.cb-overview-hero')")
            captureWeb(scenario,"before-restored")
            waitFor(scenario,"JSON.parse(localStorage.forge_cycle_builder_v2).step===2 && localStorage.forge_cycle_open_v1==='legacy-draft'")
            waitFor(scenario,"JSON.stringify(state.trainingCycles)===JSON.stringify(JSON.parse(localStorage['forge-ci-upgrade']).trainingCycles)")
        }
    }

    @Test fun upgradedHubAndIme() {
        assumeTrue(args.getString("forgeCycleTheme") == "hub-after")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario,"ForgeCycles.close();showPage('home')")
            openPrograms(scenario)
            click(scenario,"#plan .fp-tools button")
            click(scenario,"#cycles [data-cycle=legacy-draft]")
            waitFor(scenario,"document.querySelector('#fc-heading').textContent==='Сила и выносливость'")
            screen(scenario,"upgraded-draft",390)
            click(scenario,"#forge-cycle [data-cb=plan]")
            waitFor(scenario,"document.querySelector('.gs-step').innerText.includes('3')")
            screen(scenario,"upgraded-editor",390)
            back()
            click(scenario,"#forge-cycle [data-cb=discard]")
            waitFor(scenario,"!!document.querySelector('#fc-body .fh-weeks')")
            back()
            waitFor(scenario,"!ForgeCycles.isOpen()")
            click(scenario,"#cycles [data-fc=resume-card]")
            click(scenario,"#forge-cycle [data-fc=continue-builder]")
            waitFor(scenario,"document.querySelector('#fc-body [name=program-v2]').checked && document.querySelector('.gs-step').innerText.includes('2')")
            click(scenario,"#forge-cycle [data-cb=forward]")
            waitFor(scenario,"document.querySelector('#fc-body [data-week-input][name=percent]').value==='65'")
            screen(scenario,"upgraded-v2",390)
            back()
            waitFor(scenario,"!!document.querySelector('#fc-body [name=program-v2]')")
            back()
            waitFor(scenario,"!!document.querySelector('#fc-body [name=name]')")
            tap(scenario,"#fc-body [name=name]")
            waitFor(scenario,"document.body.classList.contains('forge-keyboard')")
            waitFor(scenario,"document.querySelector('#fc-footer').getBoundingClientRect().bottom<=innerHeight+1")
            screen(scenario,"keyboard",390)
            back()
            waitFor(scenario,"!document.body.classList.contains('forge-keyboard') && ForgeCycles.isOpen()")
            click(scenario,"#fc-body [name=start] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            screen(scenario,"calendar",390)
            back()
            waitFor(scenario,"!ForgeCalendar.isOpen() && ForgeCycles.isOpen()")
            click(scenario,"#fc-footer [data-cb=draft]")
            waitFor(scenario,"!ForgeCycles.isOpen()")
            waitFor(scenario,"""['trainingCycles','active','strength','programs','workouts','foods'].every(k=>
                JSON.stringify(state[k])===JSON.stringify(JSON.parse(localStorage['forge-ci-upgrade'])[k]))""")
            waitFor(scenario,"!localStorage.getItem('forge_cycle_open_v1')")
            // am instrument stops this process at the end of the test. Allow
            // WebView to persist the closed surface and then verify a fresh launch.
            Thread.sleep(1500)
            scenario.recreate()
            ready(scenario)
            checkSavedDraftIsClosed(scenario)
        }
    }

    private fun checkSavedDraftIsClosed(scenario: ActivityScenario<MainActivity>) {
        waitFor(scenario, """!ForgeCycles.isOpen() && !localStorage.getItem('forge_cycle_open_v1') &&
            JSON.parse(localStorage.getItem('forge_cycle_builder_v2'))?.cfg.name==='Черновик конструктора' &&
            state.trainingCycles.some(c=>c.id==='legacy-draft')""")
    }

    @Test fun savedDraftDoesNotCoverNextLaunch() {
        assumeTrue(args.getString("forgeCycleTheme") == "hub-closed")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            checkSavedDraftIsClosed(scenario)
        }
    }

    @Test fun cleanGraphiteWorkout() {
        assumeTrue(args.getString("forgeCycleTheme") == "hub-clean")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            waitFor(scenario,"!state.programs.length && !state.workouts.length && !state.trainingCycles.length && !state.active")
            openPrograms(scenario)
            click(scenario,"#plan .fp-tools button")
            screen(scenario,"hub",390)
            click(scenario,"#cycles [data-fc=new]")
            click(scenario,"#forge-cycle [data-fc=scratch]")
            input(scenario,"#fc-body [name=name]","Мой первый цикл")
            screen(scenario,"scratch",390)
            click(scenario,"#fc-footer [data-cb=forward]")
            click(scenario,"#fc-body [data-cb=new-program]")
            click(scenario,"#forgeProgramWizard [data-program-wizard=goal]")
            click(scenario,"#forgeProgramWizard [data-program-wizard=days]")
            input(scenario,"#forgeWizardCount","1")
            click(scenario,"#forgeProgramWizard [data-program-wizard=exercises]")
            repeat(2) { click(scenario,"#forgeProgramWizard [data-program-wizard=add]") }
            click(scenario,"#forgeProgramWizard [data-program-wizard=review]")
            input(scenario,"#forgeWizardName","Сила и техника")
            screen(scenario,"program",390)
            click(scenario,"#forgeProgramWizard [data-program-wizard=save]")
            waitFor(scenario,"document.querySelector('#fc-body [name=program-v2]')?.checked && state.programs[0].days[0].exercises.length>=2")
            screen(scenario,"selected",390)
            click(scenario,"#fc-footer [data-cb=forward]")
            input(scenario,"#fc-body [data-load-field][name=weight]","42.5")
            click(scenario,"#fc-footer [data-cb=forward]")
            waitFor(scenario,"!!document.querySelector('#fc-footer [data-cb=launch]')")
            screen(scenario,"preview",390)
            tap(scenario,"#fc-footer [data-cb=launch]")
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")),8_000)).click()
            waitFor(scenario,"state.trainingCycles.length===1 && !!document.querySelector('#fc-body .gs-day')")
            screen(scenario,"personal",390)
            click(scenario,"#fc-body [data-fc=session-start]")
            waitFor(scenario,"state.active?.trainingCycle?.rows[0].weight===42.5")
            click(scenario,"#workout [aria-label='Записать подход 1']")
            waitFor(scenario,"state.active.exercises[0].sets[0].done")
            waitFor(scenario,"""!document.querySelector('#toast.show') ||
                document.querySelector('#toast').getBoundingClientRect().bottom <=
                document.querySelector('#fp-workout-dock').getBoundingClientRect().top""")
            waitFor(scenario,"!document.querySelector('#toast.show')")
            screen(scenario,"active",390)
            js(scenario,"setTimeout(()=>n8FinishWorkout(),100);true")
            waitFor(scenario,"document.querySelector('#wrOverview .wr-metrics .wr-value strong')?.innerText.endsWith('%') === true")
            screen(scenario,"workout-review",390)
            click(scenario,"#forgeReviewSave")
            waitFor(scenario,"!state.active && state.workouts[0]?.sets.some(s=>s.weight===42.5 && s.done!==false)")
            screen(scenario,"journal",390)
            js(scenario,"ForgeCycles.close();showPage('cycles');true")
            click(scenario,"#cycles [data-fc=new]")
            click(scenario,"#forge-cycle [data-fc=browse]")
            click(scenario,"#fc-body [data-fc=strength][data-index='0']")
            screen(scenario,"strength",390)
            click(scenario,"#fc-footer [data-fc=use-strength]")
            waitFor(scenario,"document.querySelector('#fc-body [name=name]').value==='База и техника'")
            screen(scenario,"from-strength",390)
            repeat(2) { click(scenario,"#fc-footer [data-cb=forward]") }
            screen(scenario,"week",390)
            click(scenario,"#fc-footer [data-cb=forward]")
            tap(scenario,"#fc-footer [data-cb=launch]")
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")),8_000)).click()
            waitFor(scenario,"state.trainingCycles.length===2 && state.trainingCycles[0].weeks.length===10")
            click(scenario,"#fc-body [data-fc=session-start]")
            waitFor(scenario,"state.active?.trainingCycle?.rows[0].weight===45 && !state.active.cycleMeta")
            screen(scenario,"strength-active",390)
            // The following force-stop exercises a real disk restart.
            Thread.sleep(1500)
        }
    }

    @Test fun narrowGraphiteRestore() {
        assumeTrue(args.getString("forgeCycleTheme") == "hub-narrow")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            waitFor(scenario,"document.documentElement.classList.contains('forge-large-text')")
            waitFor(scenario,"state.active?.trainingCycle?.rows[0].weight===45 && state.workouts[0]?.sets.some(s=>s.weight===42.5 && s.done!==false)")
            js(scenario,"ForgeCycles.close();showPage('progress');true")
            click(scenario,"#progress [data-fc=journal]")
            screen(scenario,"history",320)
            back()
            waitFor(scenario,"!ForgeCycles.isOpen()")
            js(scenario,"showPage('cycles')")
            waitFor(scenario,"""document.querySelectorAll('.tabbar .tab').length===5 &&
                Array.from(document.querySelectorAll('.tabbar .tab')).every(tab =>
                  tab.clientWidth >= 48 && tab.scrollWidth<=tab.clientWidth+1)""")
            screen(scenario,"hub",320)
            click(scenario,"#cycles [data-fc=open-id]")
            screen(scenario,"cycle",320)
            click(scenario,"#fc-body [data-cb=plan]")
            screen(scenario,"week",320)
            click(scenario,"#fc-body .cb-week[data-value='3']")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"document.querySelector('.cb-week[aria-pressed=true]')?.dataset.value==='3'")
            screen(scenario,"restored-week",320)
            // Change a future week with a live session from week 1. The source
            // program, the active prescription and the previous log must survive.
            val diary = js(scenario,"JSON.stringify([state.programs,state.active.trainingCycle,state.workouts])")
            val percent = "#fc-body [data-load-field][name=percent]"
            waitFor(scenario,"document.querySelector('$percent')?.value==='65'")
            input(scenario,percent,"70")
            waitFor(scenario,"document.querySelector('[data-row-calculation]').innerText.includes('52,5')")
            js(scenario,"document.querySelector('[data-row-calculation]').scrollIntoView({block:'center',behavior:'instant'})")
            screen(scenario,"calculation",320)
            click(scenario,"#fc-footer [data-cb=forward]")
            tap(scenario,"#fc-footer [data-cb=launch]")
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")),8_000)).click()
            val applied = """document.querySelector('.fh-week-head')?.innerText.includes('Неделя 4') &&
                ForgeCycleModel.plannedLoad(state.trainingCycles[0],3,state.trainingCycles[0].days[0].rows[0]).weight===52.5"""
            waitFor(scenario,applied)
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,applied)
            assertEquals(diary,js(scenario,"JSON.stringify([state.programs,state.active.trainingCycle,state.workouts])"))
            screen(scenario,"applied",320)
        }
    }

    @Test fun screenLayoutAndPrograms() {
        val mode = args.getString("forgeCycleTheme")
        assumeTrue(mode == "layout-before" || mode == "layout-after")
        val before = mode == "layout-before"
        val prefix = if (before) "before" else "layout"
        // Capture the same small synthetic example on either side of the upgrade.
        // This fixture is independent of the diary used to test installation.
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario, """(()=>{
                ForgeCycles.close()
                for(let i=0;i<6 && ForgeNavigation.inspect().overlay;i++)f6HandleAndroidBack()
                const recent={id:'w-example',date:today(),name:'Тяга и плечи',duration:34,
                    sets:[{exercise:'Тяга верхнего блока',weight:35,reps:12,done:true}]}
                Object.assign(state,{active:null,trainingCycles:[],workouts:[recent],
                    weights:[{date:today(),weight:74.5}],profile:{...state.profile,name:'Алексей'}})
                renderAll()
                showPage('home')
            })()""")
            waitFor(scenario,"document.querySelector('#home .fp-week')?.offsetHeight>0")
            js(scenario,"document.querySelector('#home .fp-week').scrollIntoView({block:'center',behavior:'instant'})")
            if(!before) {
                waitFor(scenario,"""document.querySelector('#home .fp-week>span:first-child span')?.innerText==='пн' &&
                    document.querySelector('#home .fp-week>span:last-child span')?.innerText==='вс' &&
                    document.querySelector('#home .fp-week [aria-current=date]')?.dataset.date===today() &&
                    document.querySelectorAll('#home .fp-week .done').length===1""")
            }
            screen(scenario,"$prefix-week",400)
            js(scenario,"window.scrollTo(0,document.documentElement.scrollHeight)")
            if (!before) {
                waitFor(scenario,"""(()=>{
                    const end=document.querySelector('#fp-home-weight .fp-card').getBoundingClientRect().bottom
                    const gap=document.querySelector('.tabbar').getBoundingClientRect().top-end
                    return scrollY>0 && gap>=0 && gap<=18
                })()""")
            }
            screen(scenario,"$prefix-home",400)
            click(scenario,".tabbar [data-page=workout]")
            waitFor(scenario,"document.querySelector('#workout.page.active')?.offsetHeight>0")
            js(scenario,"window.scrollTo(0,document.documentElement.scrollHeight)")
            if (!before) waitFor(scenario,"scrollY<=1 && document.scrollingElement.scrollHeight<=innerHeight+1")
            screen(scenario,"$prefix-workout",400)
            openPrograms(scenario)
            waitFor(scenario,"document.querySelector('#plan.page.active')?.offsetHeight>0")
            js(scenario,"""(()=>{
                const title=[...document.querySelectorAll('#plan h2')].find(e=>e.innerText.includes('Готовые программы'))
                if(!title)return
                window.scrollTo(0,scrollY+title.getBoundingClientRect().top-76)
            })()""")
            screen(scenario,"$prefix-programs",400)
            if(before) return@use
            val data = "JSON.stringify([state.programs,state.currentProgram,state.plans,state.workouts,state.weights,state.trainingCycles,state.foods])"
            val original = js(scenario,data)
            val open = "#plan [data-ready=basic-strength] .dots"
            val sheet = "#fp-program-sheet"
            val readySettings = "#plan [data-block=ready] .fp-configure"
            tap(scenario,open)
            waitFor(scenario,"document.querySelector('$sheet').open")
            screen(scenario,"layout-menu",400)
            click(scenario,"$sheet [data-fp-action=configure]")
            click(scenario,"$sheet [data-move-row='0'] [data-fp-action=move]:last-child")
            // The dirty order sheet now protects unsaved changes with a native dialog.
            back()
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button2")),8_000)).click()
            assertTrue(device.wait(Until.gone(By.res("android:id/button2")),6_000))
            waitFor(scenario,"document.querySelector('$sheet').open")
            back()
            requireNotNull(device.wait(Until.findObject(By.res("android:id/button1")),8_000)).click()
            assertTrue(device.wait(Until.gone(By.res("android:id/button1")),6_000))
            waitFor(scenario,"!document.querySelector('$sheet').open && document.querySelector('#plan [data-ready]').dataset.ready==='basic-strength'")
            click(scenario,open)
            click(scenario,"$sheet [data-fp-action=editReady]")
            input(scenario,"#n8ProgName","Сила на три дня")
            screen(scenario,"layout-edit",400)
            click(scenario,"#n8-program [onclick='n8SaveProgram()']")
            waitFor(scenario,"document.querySelector('#plan [data-ready=basic-strength] h3').textContent==='Сила на три дня'")
            click(scenario,readySettings)
            click(scenario,"$sheet [data-move-row='0'] [data-fp-action=move]:last-child")
            click(scenario,"$sheet [data-move-row='2'] .fp-eye")
            screen(scenario,"layout-order",400)
            click(scenario,"$sheet [data-fp-action=saveOrder]")
            waitFor(scenario,"document.querySelectorAll('#plan [data-ready]').length===5 && document.querySelector('#plan [data-ready]').dataset.ready==='hypertrophy'")
            click(scenario,"#plan [aria-controls=fp-plan-ready]")
            waitFor(scenario,"document.querySelector('#fp-plan-ready').hidden")
            assertEquals("Customising templates must not change user data",original,js(scenario,data))
            click(scenario,".tabbar [data-page=home]")
            click(scenario,"#home .fp-heading-row .fp-configure")
            click(scenario,"$sheet [aria-label='Скрыть · Питание сегодня']")
            screen(scenario,"layout-customize",400)
            click(scenario,"$sheet [data-fp-action=saveOrder]")
            waitFor(scenario,"!document.querySelector('#fp-home-food')")
            waitFor(scenario,"ForgeScreenLayout.saved")
            val saved = context.getSharedPreferences("forge_screen_layout",android.content.Context.MODE_PRIVATE)
            val layout = JSONObject(requireNotNull(saved.getString("v1",null)))
            assertEquals("food",layout.getJSONObject("home").getJSONArray("hidden").getString(0))
            assertEquals("Сила на три дня",layout.getJSONObject("templates").getJSONObject("basic-strength").getString("name"))
        }
    }

    @Test fun screenLayoutAfterRestart() {
        assumeTrue(args.getString("forgeCycleTheme")=="layout-restart")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario,"ForgeCycles.close();showPage('home')")
            waitFor(scenario,"document.querySelector('#fp-home-rhythm') && !document.querySelector('#fp-home-food')")
            openPrograms(scenario)
            waitFor(scenario,"document.querySelector('#fp-plan-ready')?.hidden")
            click(scenario,"[aria-controls=fp-plan-ready]")
            waitFor(scenario,"""document.querySelectorAll('#plan [data-ready]').length===5 &&
                document.querySelector('#plan [data-ready]').dataset.ready==='hypertrophy' &&
                document.querySelector('#plan [data-ready=basic-strength] h3').textContent==='Сила на три дня'""")
            click(scenario,"#plan [data-block=ready] .fp-configure")
            click(scenario,"#fp-program-sheet .fp-eye[aria-pressed=false]")
            click(scenario,"#fp-program-sheet [data-fp-action=saveOrder]")
            waitFor(scenario,"document.querySelectorAll('#plan [data-ready]').length===6")
            waitFor(scenario,"ForgeScreenLayout.saved")
            // Exercise the exact case where the WebView cache did not make
            // it to disk, independently of the speed of this emulator.
            js(scenario,"localStorage.removeItem('forge_screen_layout_v1')")
            scenario.recreate()
            ready(scenario)
            js(scenario,"showPage('plan')")
            waitFor(scenario,"""document.querySelector('#plan [data-ready]')?.dataset.ready==='hypertrophy' &&
                document.querySelector('#plan [data-ready=basic-strength] h3')?.textContent==='Сила на три дня' &&
                !!localStorage.getItem('forge_screen_layout_v1') && !document.querySelector('#fp-home-food')""")
        }
    }

    @Test fun savedClassicPlanBeforeUpgrade() {
        assumeTrue(args.getString("forgeCycleTheme") == "classic-before")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario,"ForgeCycles.close();showPage('home');true")
            openPrograms(scenario)
            click(scenario,"#plan [data-fc=open-id][data-cycle=old-cycle]")
            waitFor(scenario,"document.querySelector('#fc-heading').textContent==='План по неделям'")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"ForgeCycles.isOpen() && document.querySelector('#fc-heading').textContent==='План по неделям'")
            waitFor(scenario,"document.querySelector('#forge-cycle select[name=week]').options.length===18")
            captureWeb(scenario,"classic-plan-before")
        }
    }

    @Test fun savedClassicPlanAfterUpgrade() {
        assumeTrue(args.getString("forgeCycleTheme") == "classic-after")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            waitFor(scenario,"ForgeCycles.isOpen() && document.querySelectorAll('.cb-bar').length===18")
            assertEquals("true", js(scenario,"document.querySelector('#fc-heading').textContent==='Луч + Бок' && document.querySelectorAll('#fc-body .fh-blocks button').length===3"))
            assertEquals("true", js(scenario,"localStorage.getItem('forge_cycle_open_v1')==='old-cycle'"))
            captureWeb(scenario,"classic-plan-after")
            click(scenario,"#forge-cycle .cb-chart-panel summary")
            click(scenario,"#forge-cycle [data-cb=jump][data-value='0']")
            waitFor(scenario,"document.querySelector('#fc-heading').textContent==='Неделя 1'")
            back()
            waitFor(scenario,"document.querySelectorAll('.cb-bar').length===18")
            click(scenario,"#forge-cycle [data-cb=edit]")
            waitFor(scenario,"document.querySelector('#forge-cycle [name=competition]').value==='2027-04-17'")
            captureWeb(scenario,"classic-setup-after")
            click(scenario,"#forge-cycle [data-cb=forward]")
            waitFor(scenario,"document.querySelectorAll('#forge-cycle [name=program-v2]:checked').length===2")
            click(scenario,"#forge-cycle [data-cb=forward]")
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===8")
            captureWeb(scenario,"classic-load-after")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle [name=program-v2]')")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle [name=competition]')")
            back()
            click(scenario,"#forge-cycle [data-cb=discard]")
            waitFor(scenario,"document.querySelectorAll('.cb-bar').length===18")
            back()
            waitFor(scenario,"!ForgeCycles.isOpen() && !localStorage.getItem('forge_cycle_open_v1')")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"!ForgeCycles.isOpen()")
        }
    }
}
