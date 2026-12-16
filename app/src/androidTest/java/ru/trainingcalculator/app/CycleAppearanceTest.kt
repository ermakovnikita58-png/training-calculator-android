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

    private fun tap(scenario: ActivityScenario<MainActivity>, selector: String, edgeFraction: Double = 0.5) {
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
        assertTrue("Tap $selector at $x,$y", device.click(x,y))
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
        val painted = CountDownLatch(1)
        scenario.onActivity { activity ->
            val web = requireNotNull(findWeb(activity.window.decorView))
            web.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                override fun onComplete(requestId: Long) {
                    web.invalidate()
                    web.postOnAnimation { web.postOnAnimation { painted.countDown() } }
                }
            })
        }
        assertTrue("WebView rendered $name", painted.await(10, TimeUnit.SECONDS))
        capture(name)
    }

    private fun startFreshBuilder(scenario: ActivityScenario<MainActivity>) {
        js(scenario,"ForgeCycles.close(); localStorage.removeItem('forge_cycle_builder_v2'); showPage('home');true")
        click(scenario,".tabbar [data-page=plan]")
        click(scenario,"#plan .fp-tools button")
        click(scenario,"#cycles [data-fc=new]")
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
        click(scenario,".tabbar [data-page=plan]")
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
                assertEquals(Color.rgb(13, 21, 16),((web.parent as View).background as ColorDrawable).color)
                val appearance = androidx.core.view.WindowCompat.getInsetsController(activity.window,web)
                assertFalse(appearance.isAppearanceLightStatusBars)
                assertFalse(appearance.isAppearanceLightNavigationBars)
            }
            assertEquals("true", js(scenario,"matchMedia('(prefers-color-scheme: dark)').matches"))
            for (page in listOf("home","plan","workout","library","nutrition","progress","profile","account")) {
                js(scenario,"ForgeCycles.close();showPage('$page');true")
                waitFor(scenario,"ForgeNavigation.inspect().current==='$page'")
                assertEquals(JSONObject.quote("rgb(13, 21, 16)"),js(scenario,"getComputedStyle(document.body).backgroundColor"))
            }
            seedClassic(scenario)
            tap(scenario,"#forge-cycle .fc-settings [name=start] + button")
            waitFor(scenario,"ForgeCalendar.isOpen()")
            captureWeb(scenario,"after-classic-calendar")
            val previous = js(scenario,"document.querySelector('#forge-cycle .fc-settings [name=start]').value")
            click(scenario,"#forge-calendar [data-day='2026-12-15']")
            back()
            waitFor(scenario,"!ForgeCalendar.isOpen() && ForgeCycles.isOpen()")
            assertEquals(previous,js(scenario,"document.querySelector('#forge-cycle .fc-settings [name=start]').value"))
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
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===4")
            assertEquals("2",js(scenario,"getComputedStyle(document.querySelector('.cb-week-grid')).gridTemplateColumns.split(' ').length"))
            captureWeb(scenario,"after-weeks-150")
            js(scenario,"ForgeCycles.close();localStorage.removeItem('forge_cycle_builder_v2');true")
        }
    }

    @Test fun savedClassicPlanBeforeUpgrade() {
        assumeTrue(args.getString("forgeCycleTheme") == "classic-before")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ready(scenario)
            js(scenario,"ForgeCycles.close();showPage('home');true")
            click(scenario,".tabbar [data-page=plan]")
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
            click(scenario,"#forge-cycle [data-fc=classic-next]")
            waitFor(scenario,"document.querySelectorAll('.cb-week').length===8")
            captureWeb(scenario,"classic-load-after")
            back()
            waitFor(scenario,"!!document.querySelector('#forge-cycle [data-fc=classic-next]')")
            back()
            waitFor(scenario,"document.querySelectorAll('.cb-bar').length===18")
            back()
            waitFor(scenario,"!ForgeCycles.isOpen() && !localStorage.getItem('forge_cycle_open_v1')")
            scenario.recreate()
            ready(scenario)
            waitFor(scenario,"!ForgeCycles.isOpen()")
        }
    }
}
