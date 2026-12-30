# Julia sample
module Geometry

using LinearAlgebra: norm, dot
import Base: show, +

export Point, distance, @twice

"""
    Point{T}

A 2D point. Supports `+` and [`distance`](@ref).
"""
struct Point{T<:Real}
    x::T
    y::T
end

abstract type Shape end

mutable struct Circle <: Shape
    center::Point{Float64}
    radius::Float64
    Circle(c, r) = r < 0 ? throw(ArgumentError("negative radius $r")) : new(c, r)
end

+(a::Point, b::Point) = Point(a.x + b.x, a.y + b.y)
show(io::IO, p::Point) = print(io, "Point($(p.x), $(p.y))")

function distance(a::Point{T}, b::Point{T}; scale::Real=1.0)::Float64 where {T<:Real}
    dx, dy = a.x - b.x, a.y - b.y
    return scale * sqrt(dx^2 + dy^2)
end

area(c::Circle) = π * c.radius^2

macro twice(ex)
    quote
        $(esc(ex))
        $(esc(ex))
    end
end

const ORIGIN = Point(0, 0)
const UNITS = Dict(:m => 1.0, :cm => 1e-2, :km => 1_000.0)

function main(args::Vector{String}=ARGS)
    pts = [Point(i, 2i) for i in 1:5 if isodd(i)]
    total = 0.0
    for (i, p) in enumerate(pts)
        total += distance(p, ORIGIN; scale=UNITS[:cm])
        i % 2 == 0 && continue
    end
    while total > 1e3 || !isfinite(total)
        total /= 2
    end
    try
        c = Circle(Point(0.0, 0.0), -1.0)
        println("area = $(area(c))")
    catch err
        err isa ArgumentError ? @warn("bad circle", exception = err) : rethrow()
    finally
        @twice println(string(total, base = 10), ' ', 'c', "\t", 0x1f, true, nothing)
    end
    f = x -> x .* [1 2; 3 4]
    return map(f ∘ abs, -1:1) |> collect
end

end # module
