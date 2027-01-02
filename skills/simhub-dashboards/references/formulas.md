# Build the signal, then bind it

Read [the whole overview](reference.md) first. Use the disposable `Shift` from [scaffolding](scaffolding.md) for these examples. For a real job, work on a copy with the user's variables and resources. `try` reads saved definitions, not a pending batch. A dry run doesn't install a variable.

Start at the property. What type must come out? What should the driver see when data is missing, zero, stale or exactly on the threshold? Work backwards to the inputs and their units. Work forwards to implement:

1. Write one expression per meaningful intermediate. Test the expression itself with `try` before naming it. Predict the rows first. Read warnings too: a plausible default can mask a misspelling.
2. Add the tested expression as a variable on the copy. Test the next expression using that name. Keep quantities numeric until the last step; formatting makes text. Test the final expression even if its pieces work.
3. Bind the properties on the copy and render. For the actual destination put the tested definitions and bindings in dependency order in one batch, not a series of saves.

## Motion and colour from one reading

A 40 px dot should cross the upper half of a circle centred at (240,190), radius 150. Solve for a fraction first, not pixels. Guard the denominator and clamp overshoot. Expect 0, 0.5, 1:

```sh
simdash try Shift 'if([MaxRpm] > 0, min(1.0, max(0.0, [Rpms] / [MaxRpm])), 0)' --set MaxRpm=0,8000,8000 --set Rpms=200,4000,9000
```

Keep the decimal points: an integer first argument to `min` or `max` can round the fraction in the editor. Call that result `RevFraction`. Convert once to `Angle` in radians, from zero to π. Test both coordinates against the same three points:

```sh
simdash try Shift '[variable.RevFraction] * 3.14159265' --set MaxRpm=8000 --set Rpms=0,4000,8000
simdash try Shift '220 - 150 * cos([variable.Angle])' --set MaxRpm=8000 --set Rpms=0,4000,8000
simdash try Shift '170 - 150 * sin([variable.Angle])' --set MaxRpm=8000 --set Rpms=0,4000,8000
```

`Left` and `Top` locate the corner, so subtract half the diameter from each centre coordinate. Y grows down. Expect roughly (70,170), (220,20), (370,170). For `FillColor`, compare the fraction, not the angle. Test one RPM below and exactly at the switch:

```sh
simdash try Shift "if([variable.RevFraction] >= 0.9, '#FFFF4040', '#FF60EAC0')" --set MaxRpm=8000 --set Rpms=7199,7200
```

## A signed time difference, except on invalid laps

Suppose a supplied invalidation flag refers to the lap being compared. Confirm that relationship with the game first: a current-lap flag may not describe the last lap. Compare **durations** in seconds, then format the difference, not the operands.

```sh
simdash try Shift 'timespantoseconds([LastLapTime]) - timespantoseconds([BestLapTime])' --set LastLapTime=1:29.800,1:30.201 --set BestLapTime=1:29.800
simdash try Shift "if([LapInvalidated], 'INVALID', format(timespantoseconds([LastLapTime]) - timespantoseconds([BestLapTime]), '0.000', true))" --set LapInvalidated=false,false,true --set LastLapTime=1:29.800,1:30.201,1:34.000 --set BestLapTime=1:29.800
```

Expect `+0.000`, `+0.401`, `INVALID` for `Text`. If colour also depends on the difference, promote the first expression to a variable and compare that number, not the signed string. Decide separately how to suppress the comparison before a valid best exists.

## Who is immediately ahead in the standings?

A row number is not a car number or track distance. Assuming `Position` is overall rank, subtract one for the preceding row. Distinguish the leader from an unavailable opponent. Try both boundaries with the editor's six cars:

```sh
simdash try Shift '[Position] - 1' --set Position=1,2,8
simdash try Shift "if([Position] = 1, 'LEADING', if(driveravailable([Position] - 1), ucase(drivershortname([Position] - 1)), '—'))" --set Position=1,2,8
```

Bind this to `Text` for a single label. For a panel showing name, number and gap, share the row variable and put the availability test on the panel's `Visible`. Keep the leader message outside that panel or it will disappear too.
