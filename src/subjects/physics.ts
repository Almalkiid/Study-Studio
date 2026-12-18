import type { Course } from "./course";

export const physics: Course = {
    id: "physics",
    title: "Physics",
    section: "Motion and forces",
    units: [
        {
            title: "Describing motion",
            topics: [
                {
                    title: "Distance and displacement",
                    ideas: [
                        ["Trace your route on a map. Its full length is the distance you travelled.", "Walking back over the same path adds to your distance, even if it takes you closer to the start."],
                        ["Draw one arrow from where you started to where you finished. That arrow is your displacement.", "Its length tells you how far apart the endpoints are. Its direction tells you where you ended up relative to the start."],
                    ],
                    alternatives: [
                        ["A lift rises 8 m and drops 3 m. Its counter records 11 m of travel. The lift finishes 5 m above its start.", "Add 8 and 3 for distance. For displacement, count upward as positive and downward as negative."],
                        ["You can find a robot’s displacement from two photos taken from a fixed overhead camera with a scale marked on the floor.", "As long as the background is fixed, the photos give the endpoints. You need the route to find the total distance."],
                    ],
                    practice: [
                        ["You run one 400 m lap and finish where you started. What is your displacement?", "0 m", "400 m", "800 m", "The start and finish coincide. Your distance is 400 m, but your displacement is zero."],
                        ["You walk 9 m east and 2 m west. What is your displacement?", "7 m east", "11 m east", "7 m west", "The 2 m west cancels part of the 9 m east. You finish 7 m east of the start."],
                        ["A swimmer goes 25 m to the far wall and 10 m back. What distance has she swum?", "35 m", "15 m", "25 m", "Both lengths count toward distance. The swimmer has covered 25 + 10 = 35 m."],
                        ["Two people walk from the same gate to the same bench by different routes. What must match?", "Their displacements", "Their distances", "Their travel times", "Each displacement connects the same two points in the same direction."],
                    ],
                    checks: [
                        ["A rover starts at the 11 m mark on a track and finishes at the 4 m mark. What is its displacement along the numbered axis?", "−7 m", "+7 m", "+15 m", "Subtract the initial position from the final position. 4 − 11 = −7 m, toward the smaller numbers."],
                        ["A courier walks 60 m north, 20 m south, then 10 m north. What is the total distance?", "90 m", "50 m", "70 m", "The length of the route is 60 + 20 + 10 = 90 m. Its northward displacement is only 50 m."],
                        ["A path winds 800 m to a cabin lying 500 m due west of the trailhead. What is the hiker’s displacement from trailhead to cabin?", "500 m west", "800 m west", "300 m west", "The arrow between the endpoints points west and is 500 m long. The bends add distance."],
                        ["A drone flies 5 m east, 3 m south and 5 m west. Where is it relative to its start?", "3 m south", "13 m south", "At its starting point", "The east and west legs cancel each other. The southward leg remains."],
                        ["A dog runs 12 m on level ground. Which separation between its start and finish is impossible?", "14 m", "12 m", "0 m", "The straight line between two points is the shortest route. A 12 m path cannot connect points 14 m apart."],
                    ],
                },
                {
                    title: "Speed and velocity",
                    ideas: [
                        ["Average speed tells you how much distance you covered per unit of time. Divide total distance by the full elapsed time.", "A 60 m walk taking 30 s averages 2 m/s, even if you pause partway through."],
                        ["Average velocity uses displacement divided by elapsed time. Include the direction whenever it is nonzero.", "If you finish 12 m west of your start after 4 s, your average velocity is 3 m/s west, whatever route you followed."],
                    ],
                    alternatives: [
                        ["A speedometer can read 20 km/h all the way around a bend while the car’s velocity changes.", "Velocity includes direction. Turning changes the direction in which the car moves."],
                        ["To combine two walking speeds, return to total distance and total time.", "If you spend 1 s at 4 m/s and 3 s at 2 m/s, you cover 10 m in 4 s. Your average speed is 2.5 m/s."],
                    ],
                    practice: [
                        ["A cyclist rides around a circular track at a steady 6 m/s. Which changes during the turn, speed or velocity?", "Velocity only", "Speed only", "Neither quantity", "The direction of motion changes throughout the turn. The speed remains 6 m/s."],
                        ["You cover 24 m in 8 s, including a short pause. What is your average speed?", "3 m/s", "16 m/s", "192 m/s", "Divide the total distance by the time from start to finish. 24 ÷ 8 = 3 m/s."],
                        ["A runner goes 40 m east and 20 m west in 10 s. What is the runner’s average velocity?", "2 m/s east", "6 m/s east", "2 m/s west", "The displacement is 20 m east. Divide that by 10 s to get 2 m/s east."],
                        ["A toy moves at 1 m/s for 2 s, then 4 m/s for 1 s. What is its average speed?", "2 m/s", "2.5 m/s", "3 m/s", "The toy covers 2 m and then 4 m. That makes 6 m in 3 s."],
                    ],
                    checks: [
                        ["A bus goes 900 m in 60 s, then waits 30 s. What is its average speed over the whole interval?", "10 m/s", "15 m/s", "30 m/s", "The wait counts toward the 90 s elapsed. Divide 900 m by 90 s."],
                        ["A skater completes two full laps in 80 s. Each lap is 200 m. What is the skater’s average velocity?", "0 m/s", "2.5 m/s", "5 m/s", "After two laps the start and finish coincide. The displacement divided by 80 s is zero."],
                        ["A train travels straight north at 15 m/s for 12 s. How far does it travel?", "180 m", "27 m", "1.25 m", "At a constant speed, multiply speed by time. The train covers 15 × 12 = 180 m."],
                        ["A ferry leaves a dock, follows a winding 600 m route in 100 s and ends 400 m east of the dock. What is its average velocity?", "4 m/s east", "6 m/s east", "2 m/s east", "Use the 400 m eastward displacement and the full 100 s. The route length would give average speed."],
                        ["Two cars pass each other, one going north at 50 km/h and the other south at 50 km/h. What matches at that instant?", "Speed only", "Velocity only", "Both speed and velocity", "Each car covers the same distance per hour at that instant. The directions are opposite."],
                    ],
                },
                {
                    title: "Acceleration",
                    ideas: [
                        ["Average acceleration measures the change in velocity per second. Subtract the starting velocity from the final velocity, then divide by elapsed time.", "Going from 2 m/s to 8 m/s in 3 s gives (8 − 2) ÷ 3 = 2 m/s² along the positive axis."],
                        ["An object speeds up when acceleration points along its motion. It slows down when acceleration points the other way.", "A minus sign tells you which way the acceleration points. To tell whether speed is increasing, check the direction of velocity too."],
                    ],
                    alternatives: [
                        ["Take east as positive. A scooter moving west changes velocity from −2 to −5 m/s in 1 s.", "Its acceleration averages −3 m/s². Both velocity and acceleration point west, so its speed increases."],
                        ["A ball tossed straight up slows, stops for an instant and falls. Gravity keeps accelerating it downward even at the top.", "An instant of zero velocity tells you how fast the ball is moving right then. Its velocity is still changing."],
                    ],
                    practice: [
                        ["Can a car accelerate while its speedometer stays at 40 km/h?", "Yes, by turning", "Only by driving straight", "No, its speed must change", "Turning changes velocity because the direction changes. A change in velocity means acceleration."],
                        ["A cart’s velocity rises from +4 to +10 m/s in 2 s. What is its average acceleration?", "+3 m/s²", "+5 m/s²", "+6 m/s²", "The change is +6 m/s. Divide by 2 s to get +3 m/s²."],
                        ["A train moves west and accelerates west. What happens to its speed?", "It increases", "It decreases", "It stays constant", "The acceleration points in the same direction as the motion, so the train gains speed."],
                        ["A bicycle slows from +12 to +4 m/s in 4 s. What is its average acceleration?", "−2 m/s²", "+2 m/s²", "−8 m/s²", "The velocity change is 4 − 12 = −8 m/s. Dividing by 4 s gives −2 m/s²."],
                    ],
                    checks: [
                        ["A runner starts from rest and accelerates steadily at 2 m/s² east for 5 s. What is the final velocity?", "10 m/s east", "7 m/s east", "2.5 m/s east", "The runner gains 2 m/s east each second. After 5 s that adds up to 10 m/s east."],
                        ["A lift travels straight down at a constant 3 m/s for 6 s. What is its acceleration during that interval?", "0 m/s²", "0.5 m/s² down", "3 m/s² down", "Neither the speed nor the direction changes. The change in velocity is zero."],
                        ["A puck rebounds from +5 m/s to −3 m/s in 0.5 s. What is its average acceleration?", "−16 m/s²", "−4 m/s²", "+16 m/s²", "The reversal matters. The velocity change is −3 − 5 = −8 m/s, and −8 ÷ 0.5 = −16 m/s²."],
                        ["A vehicle travelling south is slowing down on a straight road. Which way does its acceleration point?", "North", "South", "It has no acceleration", "Slowing down along a straight line requires acceleration opposite the direction of travel."],
                        ["A ball leaves your hand moving upward. At the highest point, what is its acceleration if air resistance is negligible?", "Downward", "Zero", "Upward", "Gravity acts throughout the flight. It changes the ball’s velocity from upward to downward."],
                    ],
                },
            ],
        },
        {
            title: "Explaining motion",
            topics: [
                {
                    title: "Net force",
                    ideas: [
                        ["Choose one object. Add all the forces acting on it, taking their directions into account. The result is the net force.", "A 10 N push right and a 6 N push left on the same cart leave a net force of 4 N right. N stands for newton."],
                        ["Zero net force means constant velocity. An object at rest stays at rest, and a moving object keeps its speed and direction.", "A box sliding straight at steady speed can have a pull forward and friction backward. Those forces balance."],
                    ],
                    alternatives: [
                        ["A shelf supports a stationary vase. Gravity pulls the vase down while the shelf pushes it up.", "The forces on the vase cancel. Individual forces can be present even when the net force is zero."],
                        ["A sled glides east as friction pulls it west. The net force points west while the sled still moves east.", "Net force tells you the direction of acceleration. The sled can keep moving east as it slows."],
                    ],
                    practice: [
                        ["A puck glides straight across ice at steady speed. What is the net force on it?", "Zero", "Forward", "Backward", "Its velocity stays constant, so it has zero acceleration and zero net force."],
                        ["A cart feels 12 N right, 5 N left and 3 N left. What is the net horizontal force?", "4 N right", "10 N right", "20 N right", "The two leftward forces total 8 N. Subtract that from 12 N right."],
                        ["A lamp hangs still from one vertical cable. Its weight is 20 N. How hard does the cable pull on the lamp?", "20 N up", "0 N", "20 N down", "The cable’s upward pull must balance the lamp’s downward weight."],
                        ["A rolling ball moves right while a net force acts left. What happens before it stops?", "It slows down", "It speeds up", "It keeps a constant speed", "The force accelerates the ball against its current motion, reducing its speed."],
                    ],
                    checks: [
                        ["Two people push a crate east with 15 N and 9 N. Friction acts west with 11 N. What is the net horizontal force?", "13 N east", "5 N west", "35 N east", "Add the eastward forces to get 24 N, then subtract 11 N west. The result is 13 N east."],
                        ["A parachutist falls straight down at a constant speed. How does air resistance compare with weight?", "Equal in size and opposite in direction", "Smaller than weight", "Greater than weight", "Constant velocity means zero net force. The upward air resistance balances the downward weight."],
                        ["A probe far from planets travels east at 40 m/s. Its engines turn off and the net force becomes zero. How does it move afterward?", "East at 40 m/s", "East with decreasing speed", "It stops immediately", "With zero net force the probe keeps its original velocity. No continuing thrust is needed."],
                        ["A student pushes a cabinet horizontally with 50 N. It stays still. What friction force does the floor exert?", "50 N against the push", "Less than 50 N against the push", "0 N", "Static friction balances the applied push. A smaller opposing force would leave a net force."],
                        ["A marble moves in a circle at constant speed. Which claim about its net force is correct?", "It is nonzero because direction changes", "It is zero because speed is steady", "It always points along the motion", "Turning requires acceleration even at constant speed. The net force points toward the circle’s centre."],
                    ],
                },
                {
                    title: "Force, mass and acceleration",
                    ideas: [
                        ["For a fixed mass, acceleration equals net force divided by mass. Use newtons for force and kilograms for mass.", "A 6 N net force on a 2 kg cart gives 6 ÷ 2 = 3 m/s². The acceleration points along the net force."],
                        ["Imagine pushing an empty trolley and a loaded one with the same net force. The heavier trolley gains speed more slowly from rest.", "Doubling the mass halves the acceleration. To keep acceleration unchanged, double the net force too."],
                    ],
                    alternatives: [
                        ["Start with the net force. A 14 N pull forward against 4 N of friction gives a 5 kg sled just 10 N forward overall.", "Now divide 10 N by 5 kg. Its acceleration is 2 m/s² forward."],
                        ["A newton is the force that gives a 1 kg mass an acceleration of 1 m/s².", "Multiply mass by acceleration to find the net force. For example, 3 kg × 4 m/s² = 12 N."],
                    ],
                    practice: [
                        ["The same net force pushes two carts from rest. One has twice the mass of the other. How does the heavier cart’s acceleration compare?", "Half as large", "Twice as large", "The same", "Acceleration equals net force divided by mass. A denominator twice as large halves the result."],
                        ["What acceleration does a 12 N net force east give a 4 kg cart?", "3 m/s² east", "48 m/s² east", "3 m/s² west", "Divide 12 N by 4 kg. Acceleration points east, along the net force."],
                        ["A 3 kg toy feels 11 N forward and 5 N backward. What is its acceleration?", "2 m/s² forward", "6 m/s² forward", "2 m/s² backward", "The net force is 6 N forward. Divide by 3 kg to get 2 m/s² forward."],
                        ["What net force accelerates a 2 kg box at 5 m/s² to the left?", "10 N left", "2.5 N left", "10 N right", "Multiply 2 kg by 5 m/s². The net force and acceleration point in the same direction."],
                    ],
                    checks: [
                        ["A 1,200 kg car accelerates forward at 2 m/s². How large is the net force on the car?", "2,400 N", "600 N", "1,200 N", "Multiply the mass by the acceleration. 1,200 × 2 = 2,400 N."],
                        ["A net force of 18 N gives a cart an acceleration of 3 m/s². What is its mass?", "6 kg", "54 kg", "15 kg", "Rearrange the force equation to find mass. Divide 18 N by 3 m/s²."],
                        ["A 5 kg crate is pulled with 30 N east. Friction acts with 10 N west. What is the crate’s horizontal acceleration?", "4 m/s² east", "6 m/s² east", "8 m/s² east", "Subtract friction first. The 20 N net force east divided by 5 kg gives 4 m/s² east."],
                        ["An engineer triples a robot’s mass and doubles its net force. How does the acceleration compare with the original?", "Two thirds as large", "One and a half times as large", "Six times as large", "Acceleration scales with force and inversely with mass. The ratio is 2 ÷ 3."],
                        ["An 8 kg trolley moves north. A net force of 4 N acts south. What is its acceleration at that instant?", "0.5 m/s² south", "0.5 m/s² north", "2 m/s² south", "Divide 4 N by 8 kg. The net force determines the acceleration direction even while the trolley travels north."],
                    ],
                },
                {
                    title: "Action and reaction",
                    ideas: [
                        ["When your hand pushes a wall, the wall pushes your hand at the same time. The forces have equal sizes and opposite directions.", "Each force acts on a different object. To identify the partner, swap which object pushes and which object receives the push."],
                        ["Two skaters push apart. They exert equal forces on each other, yet the lighter skater can accelerate more.", "With negligible horizontal friction, each skater’s acceleration equals the push divided by their own mass."],
                    ],
                    alternatives: [
                        ["You walk forward by pushing backward on the ground. The ground exerts a forward friction force on your shoe.", "One force acts on the ground and the other on you. Only the forward force belongs on your own force diagram."],
                        ["A book rests on a desk. Gravity and the desk’s support balance on the book. Both of those forces act on one object.", "The partner of the desk’s upward force on the book is the book’s downward force on the desk."],
                    ],
                    practice: [
                        ["A heavy truck collides with a small car. During contact, which exerts the larger force on the other?", "Both forces are the same size", "The truck", "The car", "The contact forces form a pair. Different masses can produce very different accelerations."],
                        ["A swimmer pushes water backward. Which force is the partner of this push?", "Water pushes the swimmer forward", "Gravity pulls the swimmer down", "Water supports the swimmer upward", "Swap the two participants and reverse the direction. The water pushes forward on the swimmer."],
                        ["A boot pushes the ground backward with 70 N. What force does the ground exert on the boot horizontally?", "70 N forward", "70 N backward", "0 N", "The interaction produces an equally strong force in the opposite direction on the boot."],
                        ["Which force pairs with Earth’s gravitational pull on a falling ball?", "The ball’s pull on Earth", "Air resistance on the ball", "The ball’s push on the air", "The interaction is gravitational and involves Earth and the ball. Both bodies pull on each other."],
                    ],
                    checks: [
                        ["Two skaters of mass 40 kg and 80 kg push apart on frictionless ice. How do their acceleration magnitudes compare?", "The lighter skater’s is twice as large", "They are equal", "The heavier skater’s is twice as large", "The forces are equal in magnitude. Dividing by half the mass gives twice the acceleration."],
                        ["A rocket expels gas backward in empty space. Why can it accelerate forward?", "The gas pushes the rocket forward", "The exhaust pushes on surrounding air", "The rocket pulls itself forward", "The rocket pushes the gas backward and receives a forward force from the gas. No atmosphere is required."],
                        ["A magnet attracts a steel pin with a force of 0.2 N. What force does the pin exert on the magnet?", "0.2 N toward the pin", "0.2 N away from the pin", "Zero because the pin is smaller", "The magnetic attraction is mutual. The force on each object points toward the other object."],
                        ["A person stands still on a scale. Which force partners the scale’s upward push on the person?", "The person’s downward push on the scale", "Earth’s downward pull on the person", "The floor’s upward push on the scale", "The partner acts on the scale and comes from the person. Earth’s pull balances the support on the person."],
                        ["A bat strikes a ball. Why do the bat’s force on the ball and the ball’s force on the bat fail to cancel on the ball?", "Only one of those forces acts on the ball", "The bat pushes harder than the ball", "The ball starts pushing after contact ends", "Add forces acting on the object you chose. The second force acts on the bat at the same time."],
                    ],
                },
            ],
        },
    ],
};
